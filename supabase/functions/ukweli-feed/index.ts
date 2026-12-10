import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// ── Ukweli auto-feed: Radar → draft Myths cards + "Catch the Latest" entries ──
// Runs on a schedule (.github/workflows/ukweli-feed.yml). Reads recent Radar items,
// asks Claude which ones deserve (a) a myth-buster card or (b) a Catch the Latest
// entry, then drafts each in English, Kiswahili and Sheng. Everything is saved
// HIDDEN (active=false, auto_status='pending'). An admin approves, edits or
// rejects drafts in the hub (Myths desk / Latest desk). The AI never publishes.

const SUPABASE_URL  = Deno.env.get('SUPABASE_URL') || ''
const SERVICE       = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
const ANTHROPIC_KEY = Deno.env.get('ANTHROPIC_API_KEY') || ''
const RESEND_KEY    = Deno.env.get('RESEND_API_KEY') || ''
const ALERT_TO      = Deno.env.get('FEED_ALERT_TO') || Deno.env.get('RADAR_ALERT_TO') || ''   // set as a Supabase secret
const ALERT_FROM    = Deno.env.get('RADAR_ALERT_FROM') || 'Imaarisha Radar <alerts@imaarishasrhr.org>'
const ADMIN_URL     = Deno.env.get('HUB_ADMIN_URL')    || 'https://admin.imaarishasrhr.org'
const DRAFT_MODELS  = [Deno.env.get('FEED_MODEL'), 'claude-opus-5-5', 'claude-sonnet-5-5'].filter(Boolean) as string[]
const FAST_MODELS   = ['claude-sonnet-5-5', 'claude-opus-5-5']
const sb = createClient(SUPABASE_URL, SERVICE)

const LOOKBACK_DAYS  = 14
const MAX_PICKS      = 3     // drafts per run (keeps a run inside the edge-function time limit)
const MAX_PER_TYPE   = 2
const MIN_GAP_HOURS  = 5     // public (anon) callers can't trigger paid runs more often than this
const TYPOLOGIES = ['contraceptive_myth', 'fertility_abortion', 'anti_cse', 'faith_healing']
const KINDS      = ['ruling', 'law', 'bill', 'policy', 'method', 'guidance', 'service']

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

// ── Claude helper: tries models in order; drops web search if the account can't use it ──
async function claude(opts: { system: string, user: string, maxTokens: number, models?: string[], search?: boolean }): Promise<string> {
  let lastErr = ''
  let search = !!opts.search
  for (const model of [...new Set(opts.models || DRAFT_MODELS)]) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const body: any = { model, max_tokens: opts.maxTokens, system: opts.system, messages: [{ role: 'user', content: opts.user }] }
      if (search) body.tools = [{ type: 'web_search_20250305', name: 'web_search', max_uses: 4 }]
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': ANTHROPIC_KEY, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify(body),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        // With web search the answer arrives in several text blocks; the JSON is in the last ones.
        const text = (data?.content || []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('\n').trim()
        if (text) return text
        lastErr = `${model}: empty answer`
        break
      }
      lastErr = `${model}: ${data?.error?.message || `HTTP ${res.status}`}`
      if (search && /web_search|tool/i.test(lastErr)) { search = false; continue }   // search not enabled → retry plain
      break
    }
    console.error('ukweli-feed:', lastErr)
  }
  throw new Error(lastErr || 'no answer from Claude')
}
const parseJson = (text: string) => {
  const m = text.match(/\{[\s\S]*\}/)
  return JSON.parse(m ? m[0] : text)
}

// Best-effort article text (Google News links are redirects and usually yield nothing).
async function articleText(url: string): Promise<string> {
  if (!url || /news\.google\./.test(url)) return ''
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 8000)
    const r = await fetch(url, { signal: ctl.signal, headers: { 'User-Agent': 'Mozilla/5.0 (UkweliSRHR feed)' } })
    clearTimeout(t)
    if (!r.ok || !(r.headers.get('content-type') || '').includes('html')) return ''
    const html = await r.text()
    return html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<nav[\s\S]*?<\/nav>|<footer[\s\S]*?<\/footer>/gi, ' ')
      .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, "'")
      .replace(/\s+/g, ' ').trim().slice(0, 12000)
  } catch { return '' }
}

// ── Prompts ───────────────────────────────────────────────────────────────────
const TRIAGE_SYSTEM = `You are the content editor of UkweliSRHR, an anonymous Kenyan youth (15–24) sexual and reproductive health and rights app. Its Trending tab has two hand-curated parts that have gone stale:

1. MYTH cards: a false or misleading claim about the body, contraception, fertility, abortion, HIV/STIs, sexuality education or faith healing that young Kenyans are actually hearing, plus the truth. Pick a "myth" only when a source item shows a specific false claim circulating (the claim itself, or reporting that it is spreading). Medically accurate reporting with no false claim in it is NOT a myth.
2. CATCH THE LATEST: a real, recent development young Kenyans should know about — a court ruling, a law or bill, a government policy, a new health method or option, official guidance, or a new service. It must be a concrete event (something decided, passed, launched or released), ideally in Kenya or directly affecting Kenya. Opinion pieces, general explainers and campaign posts are NOT developments.

You get numbered Radar items, plus the myths and developments already on the app or waiting for review. Rules:
- Never pick something already covered (same claim or same development, even if worded differently).
- Several items about the same story or the same claim become ONE pick listing all their numbers.
- Prefer what matters most to young Kenyans and is most likely to be spreading or useful now.
- Pick at most ${MAX_PER_TYPE} myths and ${MAX_PER_TYPE} developments, and at most ${MAX_PICKS} picks in total. Picking nothing is fine.

Return ONLY JSON:
{"picks":[{"type":"myth"|"latest","items":[1,4],"topic":"short label","typology":"contraceptive_myth|fertility_abortion|anti_cse|faith_healing (myths only)","kind":"ruling|law|bill|policy|method|guidance|service (latest only)","why":"one sentence for the editor"}],
 "skips":[{"item":2,"reason":"few words"}]}
Every item number must appear in exactly one pick or one skip.`

const LATEST_SYSTEM = `You write "Catch the Latest" entries for UkweliSRHR, a Kenyan youth (15–24) SRHR app: plain-language explanations of a recent court ruling, law, bill, policy, new health method, guidance or service.

Facts: use the source material given, and if a web search tool is available, use it to confirm the key facts (what was decided, by whom, when, current status) from reliable sources (court records, Kenya Law, Parliament, Ministry of Health, WHO, major Kenyan media). Never invent case numbers, dates, judges, numbers or outcomes; if you can't confirm something, leave it out. Be legally precise: say exactly what changed and what did NOT change (e.g. the age of consent is still 18). Never say something is "now legal" unless sources say so. Neutral tone on contested issues; no legal or medical advice beyond pointing to clinics and helplines.

Write for a 16-year-old: short sentences, "you", no jargon.

Return ONLY a JSON object with these keys:
title (plain, max 12 words), kind (ruling|law|bill|policy|method|guidance|service), happened_on (YYYY-MM-DD or ""), date_label (e.g. "20 May 2026" or ""), what_happened (2–4 short sentences), what_it_means (2–4 short sentences addressed to "you", practical), status_note (one sentence: in force / under appeal / pending in Parliament / unknown), care_note (helplines if the topic involves violence, abuse, pregnancy or mental health — Kenya: 1195 GBV, 116 Childline, 1190 One2One, 1199 Kenya Red Cross — otherwise ""), sources (array of {"label","url"}: only real URLs from the source material or your search results), check (one sentence telling the editor which fact most needs checking before publishing).`

const MYTH_SYSTEM = `You write myth-buster cards for UkweliSRHR, a Kenyan youth (15–24) SRHR app. Each card takes one false claim young Kenyans are hearing and sets it straight, warmly and without shaming anyone who believed it.

Accuracy: the truth must match current WHO and Kenya Ministry of Health guidance. If a web search tool is available, use it to confirm the medical facts from reliable sources (WHO, Kenya MoH, CDC, NHS, peer-reviewed reviews). Don't overstate: if a method has real, common side effects, say so honestly and say what is NOT true. No numbers unless well established.

Return ONLY a JSON object with these keys:
typology (contraceptive_myth|fertility_abortion|anti_cse|faith_healing), claim (the myth in the words young people actually use, max 25 words, can quote a phrase from the source), why_it_feels_true (1–2 sentences: why people believe it, without mocking them), truth (2–4 short sentences, plain and accurate), what_to_do (1–2 sentences: a practical next step, e.g. talk to a youth-friendly clinic, One2One 1190), sources (array of {"label","url"}: real URLs from the source material or your search results, ideally one authoritative health source), check (one sentence telling the editor what most needs checking).`

const SHENG_RULES = `SHENG means the everyday Kiswahili-based way young people in Nairobi talk, with English words mixed in where they naturally are (e.g. "Kama uko na stress kuhusu hii, enda kliniki ya youth — wako friendly na hawatakujudge."). Kiswahili grammar and connecting words (kama, lakini, kwa sababu, ndio, sahii, aje, poa) must carry the sentences; do NOT write English sentences with a few Sheng words added. Keep it respectful and clear — no crude slang. Keep medical and legal terms precise (PEP, ARVs, P2/emergency contraception, age of consent, Court of Appeal).`

const translateSystem = (keys: string[]) => `You translate content for UkweliSRHR, a Kenyan youth SRHR app, into (1) clear standard Kiswahili (Kenyan usage) and (2) Sheng. Keep every fact, number, name, date and helpline exactly as in the English; don't add or drop meaning. Translate only these keys: ${keys.join(', ')}. Leave empty strings empty.

${SHENG_RULES}

Return ONLY JSON: {"sw":{...same keys...},"sheng":{...same keys...}}`

// ── helpers ──────────────────────────────────────────────────────────────────
const slug = (t: string) => (t || 'item').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)
const str = (v: unknown, max = 2000) => (typeof v === 'string' ? v.trim() : '').slice(0, max)
const cleanSources = (v: unknown) => (Array.isArray(v) ? v : [])
  .filter((s: any) => s && typeof s.url === 'string' && /^https?:\/\//.test(s.url))
  .slice(0, 5).map((s: any) => ({ label: str(s.label, 160), url: s.url.trim() }))

function sourceBlock(items: any[], texts: string[]) {
  return items.map((it, i) => [
    `SOURCE ${i + 1}: ${it.title}`,
    `Outlet: ${it.source_name || it.platform || 'unknown'} · published ${it.published_at ? it.published_at.slice(0, 10) : 'unknown'}`,
    `URL: ${it.url}`,
    it.snippet ? `Snippet: ${it.snippet}` : '',
    it.review_note ? `Curator note: ${it.review_note}` : '',
    texts[i] ? `Article text (may be partial):\n${texts[i]}` : '',
  ].filter(Boolean).join('\n')).join('\n\n---\n\n')
}

async function translate(en: Record<string, string>) {
  const keys = Object.keys(en)
  const out = parseJson(await claude({ system: translateSystem(keys), user: JSON.stringify(en), maxTokens: 6000, models: FAST_MODELS }))
  return { sw: out?.sw || {}, sheng: out?.sheng || {} }
}

// EN row + SW/Sheng rows that fall back to English for any field the translation missed.
function languageRows(base: Record<string, unknown>, text: Record<string, string>, tr: { sw: any, sheng: any }) {
  return [
    { ...base, language: 'en', ...text },
    ...(['sw', 'sheng'] as const).map(l => ({ ...base, language: l, ...text,
      ...Object.fromEntries(Object.entries(tr[l] || {}).filter(([k, v]) => k in text && typeof v === 'string' && (v as string).trim())) })),
  ]
}

async function draftLatest(pick: any, items: any[]) {
  const texts = await Promise.all(items.map(it => articleText(it.url)))
  const en = parseJson(await claude({ system: LATEST_SYSTEM, user: `Topic: ${pick.topic || ''}\nSuggested type: ${pick.kind || ''}\n\n${sourceBlock(items, texts)}`, maxTokens: 6000, search: true }))
  const kind = KINDS.includes(en.kind) ? en.kind : (KINDS.includes(pick.kind) ? pick.kind : 'policy')
  const happened_on = /^\d{4}-\d{2}-\d{2}$/.test(en.happened_on || '') ? en.happened_on : null
  const text = { title: str(en.title, 160), date_label: str(en.date_label, 60), what_happened: str(en.what_happened), what_it_means: str(en.what_it_means), status_note: str(en.status_note, 400), care_note: str(en.care_note, 400) }
  if (!text.title || !text.what_happened) throw new Error('latest draft missing title / what happened')
  const tr = await translate(text)
  let sources = cleanSources(en.sources)
  if (!sources.length) sources = items.map(it => ({ label: it.title, url: it.url }))
  const base = {
    group_key: `${slug(text.title)}-${Date.now().toString(36).slice(-4)}`, kind, happened_on, sources, pinned: false, active: false,
    auto_status: 'pending', auto_source: items.map(it => ({ radar_id: it.id, title: it.title, url: it.url })),
    auto_note: [pick.why, en.check ? `Check: ${en.check}` : ''].filter(Boolean).join(' · '),
  }
  const { error } = await sb.from('ukweli_updates').insert(languageRows(base, text, tr))
  if (error) throw new Error('save latest: ' + error.message)
  return text.title
}

async function draftMyth(pick: any, items: any[]) {
  const texts = await Promise.all(items.map(it => articleText(it.url)))
  const en = parseJson(await claude({ system: MYTH_SYSTEM, user: `Topic: ${pick.topic || ''}\nSuggested typology: ${pick.typology || ''}\n\n${sourceBlock(items, texts)}`, maxTokens: 5000, search: true }))
  const typology = [en.typology, pick.typology, items[0]?.typology].find(t => TYPOLOGIES.includes(t)) || 'contraceptive_myth'
  const text = { claim: str(en.claim, 300), why_it_feels_true: str(en.why_it_feels_true, 600), truth: str(en.truth, 1200), what_to_do: str(en.what_to_do, 600) }
  if (!text.claim || !text.truth) throw new Error('myth draft missing claim / truth')
  const tr = await translate(text)
  const evidence = cleanSources(en.sources)
  const base = {
    group_key: `myth-${slug(text.claim)}-${Date.now().toString(36).slice(-4)}`, typology, sort_order: 0, active: false, auto_status: 'pending',
    auto_source: [...items.map(it => ({ radar_id: it.id, title: it.title, url: it.url })), ...evidence.map(s => ({ title: s.label, url: s.url, evidence: true }))],
    auto_note: [pick.why, en.check ? `Check: ${en.check}` : ''].filter(Boolean).join(' · '),
  }
  const { error } = await sb.from('ukweli_cards').insert(languageRows(base, text, tr))
  if (error) throw new Error('save myth: ' + error.message)
  return text.claim
}

async function sendDigest(made: { type: string, title: string }[], failed: string[]) {
  if (!RESEND_KEY || !ALERT_TO || (!made.length && !failed.length)) return
  const esc = (s: string) => (s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const li = made.map(m => `<li style="margin:0 0 6px"><b>${m.type === 'myth' ? 'Myth card' : 'Catch the Latest'}:</b> ${esc(m.title)}</li>`).join('')
  const html = `<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px">
    <div style="background:#0F5132;padding:16px 22px;border-radius:12px 12px 0 0"><p style="margin:0;color:#fff;font-size:12px;font-weight:800;letter-spacing:.08em">UKWELI · NEW DRAFTS TO REVIEW</p></div>
    <div style="background:#fff;border:1px solid #e4e4e7;border-top:none;border-radius:0 0 12px 12px;padding:22px;font-size:14px;line-height:1.6;color:#18181b">
      ${made.length ? `<p>The feed drafted ${made.length} item(s) from the Radar, each in English, Kiswahili and Sheng. They stay hidden until someone approves them.</p><ul style="padding-left:18px">${li}</ul>
      <p><a href="${ADMIN_URL}" style="color:#0F5132;font-weight:700">Open the admin app</a> → Myths desk / Latest desk → “Waiting for review”. Check the facts and the Sheng before approving.</p>` : ''}
      ${failed.length ? `<p style="color:#B3261E">Problems this run:</p><pre style="white-space:pre-wrap;font-size:12px;background:#fef2f2;padding:10px;border-radius:8px">${esc(failed.join('\n'))}</pre>` : ''}
    </div></div>`
  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: `Bearer ${RESEND_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: ALERT_FROM, to: [ALERT_TO], subject: made.length ? `Ukweli: ${made.length} new draft(s) to review` : 'Ukweli feed: run failed', html }),
    })
  } catch (e) { console.error('ukweli-feed digest:', String(e)) }
}

// ── main ─────────────────────────────────────────────────────────────────────
Deno.serve(async (req: Request) => {
  if (req.method === 'GET') return json({ status: 'ok' })
  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim()
  const trusted = !!SERVICE && jwt === SERVICE

  // Throttle untrusted callers so nobody can burn Anthropic credits by hammering the URL.
  if (!trusted) {
    const { data: last } = await sb.from('ukweli_feed_runs').select('ran_at').order('ran_at', { ascending: false }).limit(1)
    const lastAt = last?.[0]?.ran_at ? new Date(last[0].ran_at).getTime() : 0
    if (Date.now() - lastAt < MIN_GAP_HOURS * 3600e3) return json({ ok: true, skipped: `ran less than ${MIN_GAP_HOURS}h ago` })
  }
  const { data: run } = await sb.from('ukweli_feed_runs').insert({}).select('id').single()
  const finish = async (patch: Record<string, unknown>) => { if (run?.id) await sb.from('ukweli_feed_runs').update(patch).eq('id', run.id) }

  try {
    if (!ANTHROPIC_KEY) throw new Error('ANTHROPIC_API_KEY not set')
    const since = new Date(Date.now() - LOOKBACK_DAYS * 86400e3).toISOString()
    const { data: recent, error: rErr } = await sb.from('radar_items')
      .select('id,title,snippet,url,platform,source_name,published_at,scanned_at,srhr_relevance,harm_score,is_disinfo,typology,youth_visible,review_note')
      .gte('scanned_at', since).or('srhr_relevance.gte.6,youth_visible.eq.true')
      .order('scanned_at', { ascending: false }).limit(200)
    if (rErr) throw new Error('radar read: ' + rErr.message)
    const ids = (recent || []).map(r => r.id)
    const { data: seenRows } = ids.length ? await sb.from('ukweli_feed_seen').select('radar_id').in('radar_id', ids) : { data: [] as any[] }
    const seen = new Set((seenRows || []).map((s: any) => s.radar_id))
    const fresh = (recent || []).filter(r => !seen.has(r.id))
      // team-approved first, then the most harmful myths, then the most relevant
      .sort((a, b) => (Number(b.youth_visible) - Number(a.youth_visible)) || ((b.is_disinfo ? b.harm_score : 0) - (a.is_disinfo ? a.harm_score : 0)) || (b.srhr_relevance - a.srhr_relevance))
      .slice(0, 40)
    if (!fresh.length) { await finish({ considered: 0 }); return json({ ok: true, considered: 0, message: 'nothing new on the Radar' }) }

    // What's already on the app or waiting for review (EN), so nothing is drafted twice.
    const [{ data: cards }, { data: updates }] = await Promise.all([
      sb.from('ukweli_cards').select('claim').eq('language', 'en').or('active.eq.true,auto_status.eq.pending'),
      sb.from('ukweli_updates').select('title,date_label').eq('language', 'en').or('active.eq.true,auto_status.eq.pending'),
    ])
    const existing = `MYTHS ALREADY COVERED:\n${(cards || []).map((c: any) => '- ' + c.claim).join('\n') || '(none)'}\n\nDEVELOPMENTS ALREADY COVERED:\n${(updates || []).map((u: any) => `- ${u.title} (${u.date_label || ''})`).join('\n') || '(none)'}`
    const listing = fresh.map((r, i) => `${i + 1}. [${r.platform || 'news'} · ${r.source_name || ''} · ${(r.published_at || '').slice(0, 10)}${r.is_disinfo ? ` · flagged disinfo, harm ${r.harm_score}/10, ${r.typology}` : ''}${r.youth_visible ? ' · approved for youth' : ''}] ${r.title}${r.snippet ? ` — ${r.snippet.slice(0, 280)}` : ''}${r.review_note ? ` (curator: ${r.review_note})` : ''}`).join('\n')

    const triage = parseJson(await claude({ system: TRIAGE_SYSTEM, user: `${existing}\n\nRADAR ITEMS (last ${LOOKBACK_DAYS} days):\n${listing}`, maxTokens: 4000 }))
    const picks: any[] = (Array.isArray(triage?.picks) ? triage.picks : [])
      .filter((p: any) => (p.type === 'myth' || p.type === 'latest') && Array.isArray(p.items) && p.items.length)
    const counts: Record<string, number> = { myth: 0, latest: 0 }
    const chosen = picks.filter(p => counts[p.type] < MAX_PER_TYPE && (counts[p.type]++, true)).slice(0, MAX_PICKS)
    const itemsOf = (p: any) => p.items.map((n: number) => fresh[Number(n) - 1]).filter(Boolean)

    // Draft in parallel so the run fits the edge-function time limit.
    const made: { type: string, title: string }[] = []
    const failed: string[] = []
    const marks: any[] = []
    await Promise.all(chosen.map(async p => {
      const items = itemsOf(p)
      if (!items.length) return
      try {
        const title = p.type === 'myth' ? await draftMyth(p, items) : await draftLatest(p, items)
        made.push({ type: p.type, title })
        items.forEach((it: any) => marks.push({ radar_id: it.id, outcome: p.type, reason: str(p.why, 300) }))
      } catch (e) { failed.push(`${p.type} "${p.topic || ''}": ${String(e).slice(0, 300)}`) }   // not marked → retried next run
    }))
    // Skipped items are never looked at again. Picks over today's cap stay unmarked → considered next run.
    const pickedNums = new Set(picks.flatMap(p => p.items.map(Number)))
    for (const s of (Array.isArray(triage?.skips) ? triage.skips : [])) {
      const it = fresh[Number(s.item) - 1]
      if (it && !pickedNums.has(Number(s.item))) marks.push({ radar_id: it.id, outcome: 'skip', reason: str(s.reason, 300) })
    }
    if (marks.length) await sb.from('ukweli_feed_seen').upsert(marks, { onConflict: 'radar_id' })

    await finish({ considered: fresh.length, myths: made.filter(m => m.type === 'myth').length, latest: made.filter(m => m.type === 'latest').length, error: failed.join(' | ') || null })
    await sendDigest(made, failed)
    return json({ ok: failed.length === 0 || made.length > 0, considered: fresh.length, drafted: made, failed })
  } catch (e) {
    const msg = String(e).slice(0, 500)
    console.error('ukweli-feed failed:', msg)
    await finish({ error: msg })
    await sendDigest([], [msg])
    return json({ ok: false, error: msg })
  }
})
