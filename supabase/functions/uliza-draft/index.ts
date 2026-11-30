import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

// Uliza answer-drafting: given a young person's anonymous SRHR question, Claude
// drafts an answer that an admin then reviews / edits / approves before it is
// published back to the asker in the Ukweli youth app. The AI never publishes —
// it only proposes a draft. Admin-gated, CORS-enabled for the browser.

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? ""
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
const ANON = Deno.env.get("SUPABASE_ANON_KEY") ?? ""
const ANTHROPIC_KEY = Deno.env.get("ANTHROPIC_API_KEY") ?? ""
const sb = createClient(SUPABASE_URL, SERVICE)

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...CORS } })

async function callerIsAdmin(req: Request): Promise<boolean> {
  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim()
  if (!jwt) { console.error("uliza-draft: no Authorization token on the request"); return false }
  if (jwt === SERVICE) return true
  // 1) Ask the database exactly what the admin app's own data access relies on:
  //    public.is_admin(), evaluated AS the signed-in caller.
  try {
    const asCaller = createClient(SUPABASE_URL, ANON, {
      global: { headers: { Authorization: `Bearer ${jwt}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data, error } = await asCaller.rpc("is_admin")
    if (data === true) return true
    if (error) console.error("uliza-draft: is_admin() check failed —", error.message)
    else console.error("uliza-draft: is_admin() returned", JSON.stringify(data))
  } catch (e) { console.error("uliza-draft: is_admin() threw —", String(e)) }
  // 2) Fallback: verify the token with Auth, then read profiles.is_admin.
  try {
    const { data, error } = await sb.auth.getUser(jwt)
    if (error) console.error("uliza-draft: auth.getUser failed —", error.message)
    const uid = data?.user?.id
    if (!uid) return false
    const { data: p } = await sb.from("profiles").select("is_admin").eq("id", uid).single()
    return !!p?.is_admin
  } catch (e) { console.error("uliza-draft: admin fallback threw —", String(e)); return false }
}

const SYSTEM = `You are drafting an answer for UkweliSRHR, a Kenyan youth sexual & reproductive health and rights (SRHR) service. A young person (usually 15–24) has asked an anonymous question. Draft the reply a warm, trusted, non-judgmental Kenyan youth-friendly health worker would give.

Answer THE question that was asked:
- Open with the direct answer to their exact question in the first sentence or two. Do not open with praise ("Great question"), a restatement of the question, or a generic introduction.
- Address the specific details they gave (age, method, timing, symptom, situation). Do not drift into a general lecture on the topic.
- If the question is unclear or could mean two things, answer the most likely meaning and briefly cover the other.
- If they asked more than one thing, answer EVERY part, in the order asked, giving each its own short paragraph. Never skip a part or fold it away, even a small or awkward one.
- If it needs a clinical exam, test or diagnosis, say exactly what kind of visit or test and why — once, not as a refrain.

Accuracy and safety:
- Medically accurate and in line with Kenya Ministry of Health and WHO guidance. Never guess. Give concrete numbers only when they are well established (e.g. emergency contraception within 72 hours; PEP within 72 hours).
- Kenya context where useful: contraception, HIV testing and counselling are often free and confidential at public facilities and youth-friendly centres. Helplines: One2One 1190 (youth sexual health, free), GBV 1195, Childline 116, Kenya Red Cross 1199 (emotional support), emergency 999/112. Mention only the one that fits.
- For abuse, violence, self-harm, suicidal thoughts or a medical emergency, put the safety step first and keep the tone caring.

Voice:
- Plain, warm, correct grammar. Short sentences. Say "you". Sound like a real person from Kenya, not a pamphlet or a chatbot.
- No shaming, moralising, or assumptions about the asker's gender, relationship or choices.
- Avoid filler and AI-sounding phrases ("It's important to note", "Remember that", "In conclusion", "navigate", "journey", "empower").
- 80–170 words for a single question; for several questions, up to about 90 words per part. Plain text only: no markdown, headings, bullet lists or emojis. A few short paragraphs.
- Never invent personal details or address the asker by name.

This is a DRAFT a human professional will check and edit before it is published. Write only the answer text.`

// Sheng = the Kiswahili-based street language of young Nairobians, mixing in English.
// The model drifts back to English unless told firmly, especially when the notes
// it's given are in English, so the instruction is explicit and has an example.
const SHENG_RULES = `LANGUAGE: Write in SHENG, not English. Sheng here means the everyday Kiswahili-based way young people in Nairobi talk, with English words mixed in where they naturally are (e.g. "Kama uko na stress kuhusu hii, enda kliniki ya youth — wako friendly na hawatakujudge."). Kiswahili grammar and connecting words (kama, lakini, kwa sababu, ndio, sahii, aje, poa) must carry the sentences; do NOT write English sentences with a few Sheng words added. Keep it respectful and clear — no crude slang. Keep medical and legal terms precise (e.g. PEP, ARVs, emergency contraception/P2, age of consent, Court of Appeal) and explain them in simple Sheng. Even if the source text is in English, translate everything into Sheng.`

// ── "Catch the Latest" helper: notes/article text → structured youth summary ──
const LATEST_SYSTEM = `You help editors of UkweliSRHR, a Kenyan youth (15–24) SRHR app, explain a recent development (court ruling, law, bill, policy, new health method, guidance or service) in plain language.

Use ONLY facts stated in the editor's notes. Never invent case numbers, dates, judges, numbers or outcomes; if something isn't in the notes, leave that field empty. Be legally precise: say exactly what changed and what did NOT change (for example, if a ruling is about prosecution of close-in-age teens, say clearly the age of consent is still 18). Never say something is "now legal" unless the notes say so. Neutral tone on contested issues; no legal or medical advice beyond pointing to clinics and helplines.

Return ONLY a JSON object with these string keys:
title (plain, max 12 words), kind (one of: ruling, law, bill, policy, method, guidance, service), happened_on (YYYY-MM-DD or empty), date_label (e.g. "20 May 2026" or empty), what_happened (2–4 short sentences), what_it_means (2–4 short sentences addressed to "you", practical), status_note (one sentence: in force / under appeal / pending in Parliament / unknown), care_note (helplines if the topic involves violence, abuse, pregnancy or mental health — Kenya: 1195 GBV, 116 Childline, 1190 One2One, 1199 Kenya Red Cross — otherwise empty).`

async function draftLatest(body: any) {
  const notes = String(body?.notes || "").trim().slice(0, 20000)
  if (notes.length < 40) return json({ error: "notes too short" }, 400)
  const lang = String(body?.language || "en")
  const langLine = lang === "sw" ? "\n\nWrite every field in clear standard Kiswahili (Kenyan usage)." : lang === "sheng" ? "\n\nWrite every field (including the title) in Sheng.\n" + SHENG_RULES : ""
  const models = [Deno.env.get("ULIZA_MODEL"), "claude-opus-5-5", "claude-sonnet-5-5"].filter(Boolean) as string[]
  let lastErr = ""
  for (const model of [...new Set(models)]) {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": ANTHROPIC_KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model, max_tokens: 4000, system: LATEST_SYSTEM + langLine,
        messages: [{ role: "user", content: `Editor's notes / source text:\n"""\n${notes}\n"""` }] }),
    })
    const data = await res.json().catch(() => ({}))
    const text = (data?.content?.find((b: any) => b.type === "text")?.text || "").trim()
    if (res.ok && text) {
      const m = text.match(/\{[\s\S]*\}/)
      try { const update = JSON.parse(m ? m[0] : text); console.log(`uliza-draft: latest ok via ${model}`); return json({ update, model }) }
      catch { lastErr = `${model}: could not read the AI's answer as JSON`; console.error("uliza-draft:", lastErr); continue }
    }
    lastErr = `${model}: ${data?.error?.message || `Anthropic HTTP ${res.status}`}`
    console.error(`uliza-draft: latest Anthropic ${res.status} — ${lastErr}`)
    if (![400, 404, 529].includes(res.status)) break
  }
  return json({ error: lastErr || "No draft returned" }, 502)
}

// ── Feedback report helper: group youth feedback into themes for developers ──
// Input: { items: [{ id, section, lang, rating, liked, confusing, missing }] }
// Output: themes that reference item ids, so the report quotes the young
// people's real words rather than AI paraphrases.
const FEEDBACK_SYSTEM = `You help the developers of UkweliSRHR, an anonymous Kenyan youth (15–24) SRHR app (sections: Uliza = ask a question, Myth-busters, Trending, Learn, Hebu Fika = find a clinic), make sense of in-app feedback. Comments may be in English, Kiswahili or Sheng.

Group the comments into themes, separately for three fields: "confusing" (what was confusing or didn't work), "missing" (what they want added) and "liked". Rules:
- A theme is a specific, actionable issue a developer or content editor could act on (e.g. "Ask button does nothing on slow connections", "Wants answers in Sheng"), not a vague category.
- Every non-empty comment in a field belongs to exactly one theme of that field. Use a theme "Other / unclear" for leftovers.
- Order themes by number of comments, largest first. At most 8 themes per field.
- For "confusing" and "missing", give a short developer-facing "fix": the likely cause and a concrete next step (UI, content, bug, performance, language). Say "needs investigation" if you can't tell. Give "type": one of bug, ux, content, language, performance, feature, other.
- Never invent comments. Refer to comments only by their id.

Return ONLY JSON: {"confusing":[{"theme":"","type":"","fix":"","ids":[1,2]}],"missing":[...same shape...],"liked":[{"theme":"","ids":[]}],"summary":"2–3 sentences for the dev team: the most important things to fix or build next"}`

async function feedbackThemes(body: any) {
  const items = (Array.isArray(body?.items) ? body.items : []).slice(0, 600).map((x: any) => ({
    id: Number(x.id), section: String(x.section || "").slice(0, 20), lang: String(x.lang || "").slice(0, 8),
    rating: x.rating ?? null,
    liked: String(x.liked || "").slice(0, 500), confusing: String(x.confusing || "").slice(0, 500), missing: String(x.missing || "").slice(0, 500),
  })).filter((x: any) => x.liked || x.confusing || x.missing)
  if (!items.length) return json({ themes: { confusing: [], missing: [], liked: [], summary: "" } })
  const models = [Deno.env.get("ULIZA_MODEL"), "claude-opus-5-5", "claude-sonnet-5-5"].filter(Boolean) as string[]
  let lastErr = ""
  for (const model of [...new Set(models)]) {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": ANTHROPIC_KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model, max_tokens: 8000, system: FEEDBACK_SYSTEM,
        messages: [{ role: "user", content: `Feedback comments (JSON):\n${JSON.stringify(items)}` }] }),
    })
    const data = await res.json().catch(() => ({}))
    const text = (data?.content?.filter((b: any) => b.type === "text").map((b: any) => b.text).join("") || "").trim()
    if (res.ok && text && data?.stop_reason !== "max_tokens") {
      const m = text.match(/\{[\s\S]*\}/)
      try { return json({ themes: JSON.parse(m ? m[0] : text), model }) }
      catch { lastErr = `${model}: could not read the AI's themes as JSON`; console.error("uliza-draft:", lastErr); continue }
    }
    lastErr = `${model}: ${data?.error?.message || (data?.stop_reason === "max_tokens" ? "ran out of room" : `Anthropic HTTP ${res.status}`)}`
    console.error(`uliza-draft: feedback themes — ${lastErr}`)
    if (![400, 404, 529].includes(res.status) && res.ok === false) break
  }
  return json({ error: lastErr || "No themes returned" }, 502)
}

// "Is P2 safe? Where do I get it?" → ["Is P2 safe?", "Where do I get it?"]
// Splits on "?" and line breaks, dropping list numbering like "1." or "a)".
function splitParts(text: string): string[] {
  const parts = String(text || "").replace(/\r/g, "")
    .split(/(?<=\?)\s+|\n+/)
    .map((s) => s.replace(/^\s*(?:\(?\d+[.):]|\(?[a-e][.)]|[-•*])\s*/i, "").trim())
    .filter((s) => s.length > 3)
  return parts.length > 1 ? parts.slice(0, 10) : []
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS })
  try {
    if (!(await callerIsAdmin(req))) { console.error("uliza-draft: caller is not an admin (or no/expired login token)"); return json({ error: "admin only — sign out and back in, and check profiles.is_admin" }, 403) }
    if (!ANTHROPIC_KEY) { console.error("uliza-draft: ANTHROPIC_API_KEY secret is not set"); return json({ error: "ANTHROPIC_API_KEY not set" }, 500) }
    const body = await req.json().catch(() => ({}))
    if (body?.mode === "latest") return await draftLatest(body)
    if (body?.mode === "feedback_themes") return await feedbackThemes(body)
    const question = String(body?.question || "").trim()
    const language = String(body?.language || "en").trim()
    if (!question) return json({ error: "no question" }, 400)

    const LANG_LINE: Record<string, string> = {
      sw: "Write the answer in clear, standard Kiswahili (Kenyan usage), with correct grammar.",
      sheng: "The asker used the Sheng version of the app, so write the whole answer in Sheng.\n" + SHENG_RULES,
    }
    const langLine = LANG_LINE[language] ? `\n\n${LANG_LINE[language]}` : ""
    // Several questions in one message: list them so the AI can't drop one.
    const parts = splitParts(question)
    const partsLine = parts.length
      ? `\n\nThis message contains ${parts.length} separate questions. Answer all ${parts.length}, in this order:\n${parts.map((p, i) => `${i + 1}. ${p}`).join("\n")}`
      : ""
    // The admin sent an incomplete AI draft back: rewrite it to cover everything.
    const previous = String(body?.previous_draft || "").trim().slice(0, 6000)
    const missing = (Array.isArray(body?.missing) ? body.missing : [])
      .map((x: unknown) => String(x).trim()).filter(Boolean).slice(0, 10)
    const instruction = String(body?.instruction || "").trim().slice(0, 1000)
    const fixLine = previous
      ? `\n\nThe reviewing health professional rejected this earlier draft because it does not fully answer the question:\n<earlier_draft>\n${previous}\n</earlier_draft>\n`
        + (missing.length ? `It left out, or did not properly answer:\n${missing.map((m: string) => `- ${m}`).join("\n")}\n` : "")
        + (instruction ? `Reviewer's note: ${instruction}\n` : "")
        + `Write a complete new answer that answers EVERY part of the question, especially those. Keep whatever in the earlier draft was correct and useful.`
      : ""
    // Try the configured model, then fall back, so a retired or unavailable
    // model id never silently breaks drafting. Override with ULIZA_MODEL.
    const models = [Deno.env.get("ULIZA_MODEL"), "claude-opus-5-5", "claude-sonnet-5-5"].filter(Boolean) as string[]
    let lastErr = ""
    for (const model of [...new Set(models)]) {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": ANTHROPIC_KEY, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({
          model, max_tokens: 4000, system: SYSTEM,   // headroom: newer models spend part of this on reasoning
          messages: [{ role: "user", content: `The young person asked:\n"""\n${question}\n"""${partsLine}${fixLine}${langLine}` }],
        }),
      })
      const data = await res.json().catch(() => ({}))
      const draft = (data?.content?.filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n\n") || "").trim()
      // Never hand back a draft that was cut off mid-sentence.
      if (res.ok && draft && data?.stop_reason === "max_tokens") {
        console.error(`uliza-draft: ${model} hit max_tokens — draft cut off`)
        return json({ error: "the AI ran out of room and the draft was cut off — press Redraft" }, 502)
      }
      if (res.ok && draft) { console.log(`uliza-draft: ok via ${model}`); return json({ draft, model }) }
      lastErr = `${model}: ${data?.error?.message || `Anthropic HTTP ${res.status}`}`
      console.error(`uliza-draft: Anthropic ${res.status} — ${lastErr}`)
      // Only fall through to the next model for model-specific problems.
      if (![400, 404, 529].includes(res.status)) break
    }
    return json({ error: lastErr || "No draft returned" }, 502)
  } catch (e) {
    console.error("uliza-draft: crashed —", String(e))
    return json({ error: String(e) }, 500)
  }
})
