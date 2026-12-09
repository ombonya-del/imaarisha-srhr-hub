// uliza-transcribe — turn an Uliza voice note into text.
//
// Called two ways:
//   • by turnstile-verify (service role) right after a voice question is saved
//   • by an admin in the Uliza desk ("Transcribe again")
// Body: { id: <uliza_questions.id> }. Reads the audio from the PRIVATE uliza-voice
// bucket, sends it to OpenAI's transcription API, stores voice_transcript, and —
// if the asker sent the voice note without typing anything — uses the transcript
// as the question text. The audio never leaves Supabase except for that one call.
//
// Deploy (dashboard → Edge Functions → New function "uliza-transcribe", paste this,
// and turn OFF "Verify JWT" — the function checks the caller itself).
// Secret: OPENAI_API_KEY. Optional: TRANSCRIBE_MODEL (default gpt-4o-transcribe).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? ""
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
const ANON = Deno.env.get("SUPABASE_ANON_KEY") ?? ""
const OPENAI_KEY = Deno.env.get("OPENAI_API_KEY") ?? ""
const sb = createClient(SUPABASE_URL, SERVICE)

// Must match VOICE_PLACEHOLDER in turnstile-verify.
const VOICE_PLACEHOLDER = "🎙 Voice note — listen to it in the Uliza desk"

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...CORS } })

async function callerAllowed(req: Request): Promise<boolean> {
  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim()
  if (!jwt) return false
  if (jwt === SERVICE) return true
  try {
    const asCaller = createClient(SUPABASE_URL, ANON, {
      global: { headers: { Authorization: `Bearer ${jwt}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data } = await asCaller.rpc("is_admin")
    if (data === true) return true
  } catch { /* fall through */ }
  try {
    const { data } = await sb.auth.getUser(jwt)
    const uid = data?.user?.id
    if (!uid) return false
    const { data: p } = await sb.from("profiles").select("is_admin").eq("id", uid).single()
    return !!p?.is_admin
  } catch { return false }
}

const HINT = "A young Kenyan asking an anonymous sexual and reproductive health question. " +
  "They may mix English, Kiswahili and Sheng. Words like: mimba, P2, family planning, kondom, " +
  "kliniki, hedhi, period, HIV, PrEP, PEP, STI, implant, sindano, msichana, dame, msee."

async function transcribe(audio: Blob, filename: string, lang: string): Promise<string> {
  const models = [Deno.env.get("TRANSCRIBE_MODEL"), "gpt-4o-transcribe", "whisper-1"].filter(Boolean) as string[]
  let lastErr = ""
  for (const model of [...new Set(models)]) {
    const fd = new FormData()
    fd.append("file", audio, filename)
    fd.append("model", model)
    fd.append("prompt", HINT)
    // Sheng is mixed — let the model detect it rather than forcing one language.
    if (lang === "en") fd.append("language", "en")
    if (lang === "sw") fd.append("language", "sw")
    const res = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST", headers: { Authorization: `Bearer ${OPENAI_KEY}` }, body: fd,
    })
    const body = await res.json().catch(() => ({}))
    if (res.ok && typeof body.text === "string") return body.text.trim()
    lastErr = body?.error?.message || `HTTP ${res.status}`
    console.error(`uliza-transcribe: ${model} failed — ${lastErr}`)
  }
  throw new Error(lastErr || "transcription failed")
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS })
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405)
  if (!(await callerAllowed(req))) return json({ error: "Admins only" }, 403)
  if (!OPENAI_KEY) return json({ error: "OPENAI_API_KEY is not set (Edge Functions → Secrets)" }, 500)

  const { id } = await req.json().catch(() => ({}))
  if (!id) return json({ error: "Missing question id" }, 400)

  const { data: q, error } = await sb.from("uliza_questions")
    .select("id, question, language, voice_path").eq("id", id).single()
  if (error || !q) return json({ error: "Question not found" }, 404)
  if (!q.voice_path) return json({ error: "This question has no voice note" }, 400)

  const { data: audio, error: dlErr } = await sb.storage.from("uliza-voice").download(q.voice_path)
  if (dlErr || !audio) return json({ error: "Could not read the voice note: " + (dlErr?.message || "missing") }, 500)

  let text = ""
  try { text = await transcribe(audio, q.voice_path.split("/").pop() || "voice.webm", String(q.language || "en")) }
  catch (e) { return json({ error: "Transcription failed: " + String((e as Error).message || e) }, 502) }
  text = text.slice(0, 2000)

  const patch: Record<string, unknown> = { voice_transcript: text }
  const typed = String(q.question || "").trim()
  if (text.length >= 3 && (!typed || typed.includes(VOICE_PLACEHOLDER)))
    patch.question = (typed.replace(VOICE_PLACEHOLDER, "").trim() + " " + text).trim().slice(0, 2000)
  const { error: upErr } = await sb.from("uliza_questions").update(patch).eq("id", id)
  if (upErr) return json({ error: "Saved transcript failed: " + upErr.message }, 500)

  return json({ transcript: text, question_replaced: "question" in patch })
})
