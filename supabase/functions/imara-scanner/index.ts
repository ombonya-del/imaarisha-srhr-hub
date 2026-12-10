// Imara TV -> Ukweli Learn auto-feed.
// Pulls the latest videos from Imara TV's public YouTube channel (RSS, with a
// YouTube Data API fallback) every few
// hours and upserts the SRHR-relevant ones into public.ukweli_learn as embedded
// video cards (media_type 'embed'), credited to Imara TV. We only EMBED the
// public YouTube player — nothing is downloaded or rehosted. A title keyword
// filter keeps non-SRHR uploads (films, music, environment clips) out of Learn.
//
// Dec 2026: new videos no longer go live straight away. Claude checks each one,
// writes a clean title, picks the Learn topic and writes a short intro in English,
// Kiswahili and Sheng. The three versions are saved HIDDEN (auto_status 'pending')
// for an admin to approve in the hub's Learn desk. If Claude is unavailable the
// raw English card is still queued for review, never published.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const SUPABASE_URL     = Deno.env.get('SUPABASE_URL') || ''
const SUPABASE_SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
const supabase         = createClient(SUPABASE_URL, SUPABASE_SERVICE)
const ANTHROPIC_KEY    = Deno.env.get('ANTHROPIC_API_KEY') || ''
const RESEND_KEY       = Deno.env.get('RESEND_API_KEY') || ''
const ALERT_TO         = Deno.env.get('FEED_ALERT_TO') || Deno.env.get('RADAR_ALERT_TO') || ''
const ALERT_FROM       = Deno.env.get('RADAR_ALERT_FROM') || 'Imaarisha Radar <alerts@imaarishasrhr.org>'
const ADMIN_URL        = Deno.env.get('HUB_ADMIN_URL') || 'https://admin.imaarishasrhr.org'

const CHANNEL_ID = 'UCF59RXwMCGxqH-aEMOseJhg'   // Imara TV
const UPLOADS_PLAYLIST = 'UU' + CHANNEL_ID.slice(2)  // the channel's "uploads" playlist
// YouTube's RSS endpoint often answers 404/500 to cloud IPs, so we try both RSS
// forms a few times, then fall back to the YouTube Data API if a key is set
// (supabase secrets set YOUTUBE_API_KEY=...). playlistItems.list costs 1 quota unit.
const FEEDS = [
  `https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL_ID}`,
  `https://www.youtube.com/feeds/videos.xml?playlist_id=${UPLOADS_PLAYLIST}`,
]
const YOUTUBE_API_KEY = Deno.env.get('YOUTUBE_API_KEY') || ''
const RSS_ATTEMPTS = 3

type Video = { id: string, title: string, description?: string }

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

async function fromRSS(errors: string[]): Promise<Video[] | null> {
  for (let attempt = 1; attempt <= RSS_ATTEMPTS; attempt++) {
    for (const url of FEEDS) {
      try {
        const res = await fetch(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36',
            'Accept': 'application/atom+xml, application/xml, text/xml',
          },
        })
        if (!res.ok) { errors.push(`rss ${url.includes('playlist_id') ? 'playlist' : 'channel'} HTTP ${res.status}`); continue }
        const xml = await res.text()
        const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(m => m[1])
        if (!entries.length) { errors.push('rss: no entries'); continue }
        return entries.map(e => ({
          id: e.match(/<yt:videoId>([\w-]+)<\/yt:videoId>/)?.[1] || '',
          title: decode(e.match(/<title>([\s\S]*?)<\/title>/)?.[1] || ''),
          description: decode(e.match(/<media:description>([\s\S]*?)<\/media:description>/)?.[1] || '').slice(0, 1500),
        }))
      } catch (e) {
        errors.push(`rss: ${String((e as any)?.message || e)}`)
      }
    }
    if (attempt < RSS_ATTEMPTS) await sleep(1500 * attempt)
  }
  return null
}

async function fromDataAPI(errors: string[]): Promise<Video[] | null> {
  if (!YOUTUBE_API_KEY) { errors.push('api: YOUTUBE_API_KEY not set'); return null }
  const url = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=25` +
    `&playlistId=${UPLOADS_PLAYLIST}&key=${encodeURIComponent(YOUTUBE_API_KEY)}`
  try {
    const res = await fetch(url)
    if (!res.ok) {
      const body = await res.text()
      errors.push(`api HTTP ${res.status}: ${body.slice(0, 160)}`)
      return null
    }
    const data = await res.json()
    return (data.items || []).map((it: any) => ({
      id: it?.snippet?.resourceId?.videoId || '',
      title: it?.snippet?.title || '',
      description: String(it?.snippet?.description || '').slice(0, 1500),
    })).filter((v: Video) => v.title !== 'Private video' && v.title !== 'Deleted video')
  } catch (e) {
    errors.push(`api: ${String((e as any)?.message || e)}`)
    return null
  }
}

// Only auto-add uploads whose title signals SRHR relevance. Curated highlights
// (added by hand in SQL) are unaffected — this filter is just the auto gate.
const SRHR_TERMS = [
  'condom','hiv','aids','arv','sex','sexual','reproductive','contracept','family planning',
  'pregnan','consent','harassment','gender','sti','abortion','menstru','period','puberty',
  'relationship','defilement','fgm','teen','adolescent','uzazi','mimba','ukimwi','ngono',
  'health','srhr','prep','fertility',
]
// Terms match at the start of a word ("contracept" → "contraceptive", "teen" →
// "teenage"). Short abbreviations must be the WHOLE word: " sti" used to match
// "still", which let a film trailer in and filed a break-up video under HIV.
const WHOLE_WORD = new Set(['sti', 'aids', 'arv', 'prep', 'hiv', 'gbv', 'sex'])
const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
function hasTerm(text: string, term: string): boolean {
  const w = term.trim().toLowerCase()
  const re = WHOLE_WORD.has(w) ? new RegExp(`\\b${esc(w)}s?\\b`, 'i') : new RegExp(`\\b${esc(w)}`, 'i')
  return re.test(text)
}
function isSRHR(title: string): boolean {
  return SRHR_TERMS.some(term => hasTerm(title || '', term))
}

// Map an Imara TV title to one of the six Learn themes (best-effort keywords).
const TOPIC_RULES: [string, string[]][] = [
  ['gbv', ['harass','gbv','gender-based','gender based','rape','defilement','abuse','assault','violence','campusmetoo','sponsor','married too early','she said no','fgm','trafficking','cut']],
  ['hiv', ['hiv','aids','arv',' sti','stis','prep','ukimwi']],
  ['contraception', ['condom','contracept','family planning',' pill','implant','injection','morning after','emergency pill','pregnan','uzazi wa mpango','kondomu']],
  ['consent', ['consent','healthy relationship','relationship','ridhaa']],
  ['rights', ['your rights','the law','legal','haki']],
  ['body', ['puberty','menstru','period','growing up','your body','adolescen','mwili']],
]
function classifyTopic(title: string): string | null {
  for (const [cat, ws] of TOPIC_RULES) { if (ws.some(w => hasTerm(title || '', w))) return cat }
  return null
}

function decode(s: string): string {
  return (s || '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#x27;/g, "'").trim()
}

// ── Claude: clean title, Learn topic, short intro — EN / SW / Sheng ───────────
const LEARN_TOPICS = ['contraception', 'consent', 'hiv', 'rights', 'gbv', 'body', 'mental']
const MODELS = [Deno.env.get('LEARN_MODEL'), 'claude-sonnet-5-5', 'claude-opus-5-5'].filter(Boolean) as string[]
const MAX_NEW_PER_RUN = 4   // anything beyond this waits for the next run (every 6h)

const ENRICH_SYSTEM = `You prepare Imara TV YouTube videos for the Learn tab of UkweliSRHR, an anonymous Kenyan youth (15–24) sexual and reproductive health and rights app. You get a video's YouTube title and description.

1. Decide if it belongs in Learn: it must help a young person understand sexual and reproductive health, relationships and consent, HIV/STIs, contraception, puberty and the body, gender-based violence, their rights, or mental health linked to these. Films, music, trailers and unrelated news do NOT belong.
2. Write a clean, plain title (fix spelling and capitals, max 10 words, keep the video's meaning — don't promise what it doesn't cover).
3. Pick ONE topic: contraception | consent | hiv | rights | gbv | body | mental — or "" if none fits well. (consent = relationships and consent; gbv = violence, abuse, harassment, FGM, trafficking; rights = laws and legal rights; body = puberty, periods, growing up.)
4. Write a 1–2 sentence intro saying what the young person will learn from the video, based only on the title and description. Warm, plain, no hype. End with nothing else (the app credits Imara TV).
5. Translate title and intro into clear standard Kiswahili (Kenyan usage) and into Sheng. Sheng = the everyday Kiswahili-based way young Nairobians talk with English words mixed in naturally; Kiswahili grammar must carry the sentence, respectful, no crude slang; keep terms like HIV, PrEP, FGM, consent precise.

Return ONLY JSON:
{"fits":true|false,"why":"one short sentence for the editor","topic":"","en":{"title":"","intro":""},"sw":{"title":"","intro":""},"sheng":{"title":"","intro":""}}`

async function enrich(v: Video): Promise<any | null> {
  if (!ANTHROPIC_KEY) return null
  for (const model of [...new Set(MODELS)]) {
    try {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': ANTHROPIC_KEY, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model, max_tokens: 1500, system: ENRICH_SYSTEM,
          messages: [{ role: 'user', content: `Title: ${v.title}\n\nDescription:\n${v.description || '(none)'}` }] }),
      })
      const data = await res.json().catch(() => ({}))
      const text = (data?.content || []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('').trim()
      if (res.ok && text) { const m = text.match(/\{[\s\S]*\}/); return JSON.parse(m ? m[0] : text) }
      console.error(`imara-scanner: ${model} — ${data?.error?.message || res.status}`)
    } catch (e) { console.error(`imara-scanner: ${model} — ${String(e)}`) }
  }
  return null
}

const clip = (v: unknown, n: number) => (typeof v === 'string' ? v.trim() : '').slice(0, n)

// ── One-off: Kiswahili + Sheng drafts for videos already live in English ─────
// POST {"mode":"translate_existing"}. Safe to repeat: videos that already have
// SW/Sheng versions (live or waiting) are skipped. Drafts go to the review queue.
const TRANSLATE_SYSTEM = `You translate Learn cards for UkweliSRHR, an anonymous Kenyan youth (15–24) SRHR app. Each card is an Imara TV video with an English title and sometimes a short intro. For each card write:
- a Kiswahili title and a 1–2 sentence Kiswahili intro (clear standard Kiswahili, Kenyan usage)
- a Sheng title and a 1–2 sentence Sheng intro. Sheng = the everyday Kiswahili-based way young Nairobians talk, English words mixed in naturally; Kiswahili grammar carries the sentence; respectful, no crude slang.
If there is no English intro, write the intros from the title only: say plainly what the video is about, and don't invent details. Keep terms like HIV, PrEP, STIs, FGM, consent precise.
Return ONLY JSON: {"cards":[{"id":"<the id given>","sw":{"title":"","intro":""},"sheng":{"title":"","intro":""}}]}`

async function translateExisting() {
  const { data: rows, error } = await supabase.from('ukweli_learn')
    .select('id,ext_id,group_key,title,intro,topic,language,color,emoji,sort_order,media_url,media_type,points,auto_status')
    .like('ext_id', 'imara-%')
  if (error) return json({ ok: false, error: error.message }, 200)
  const all = rows || []
  const have = new Set(all.map(r => r.ext_id))
  const todo = all.filter(r => r.language === 'en' && /^imara-[\w-]{11}$/.test(r.ext_id || '')
    && r.auto_status !== 'skipped' && (!have.has(`${r.ext_id}-sw`) || !have.has(`${r.ext_id}-sheng`)))
  let queued = 0
  const failed: string[] = []
  for (let i = 0; i < todo.length; i += 12) {
    const batch = todo.slice(i, i + 12)
    const user = JSON.stringify(batch.map(r => ({ id: r.ext_id, title: r.title,
      intro: r.intro && !/^from imara tv\.?$/i.test(r.intro.trim()) ? r.intro : '' })))
    let out: any = null
    for (const model of [...new Set(MODELS)]) {
      try {
        const res = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-api-key': ANTHROPIC_KEY, 'anthropic-version': '2023-06-01' },
          body: JSON.stringify({ model, max_tokens: 8000, system: TRANSLATE_SYSTEM, messages: [{ role: 'user', content: user }] }),
        })
        const data = await res.json().catch(() => ({}))
        const text = (data?.content || []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('').trim()
        if (res.ok && text) { const m = text.match(/\{[\s\S]*\}/); out = JSON.parse(m ? m[0] : text); break }
        failed.push(`${model}: ${data?.error?.message || res.status}`)
      } catch (e) { failed.push(`${model}: ${String(e)}`) }
    }
    if (!out) continue
    const inserts: any[] = []
    for (const c of (Array.isArray(out.cards) ? out.cards : [])) {
      const en = batch.find(r => r.ext_id === c.id)
      if (!en) continue
      const gk = en.group_key || en.ext_id
      if (!en.group_key) await supabase.from('ukweli_learn').update({ group_key: gk }).eq('id', en.id)
      for (const l of ['sw', 'sheng'] as const) {
        if (have.has(`${en.ext_id}-${l}`) || !clip(c[l]?.title, 200)) continue
        inserts.push({ ext_id: `${en.ext_id}-${l}`, group_key: gk, language: l, topic: en.topic,
          title: clip(c[l].title, 200), intro: clip(c[l]?.intro, 600) || null,
          color: en.color, emoji: en.emoji, sort_order: en.sort_order, points: [], media_url: en.media_url, media_type: en.media_type,
          active: false, auto_status: 'pending', auto_note: `Translation of a video already live in English: “${en.title}”. Approving adds the Kiswahili and Sheng versions; Reject leaves the English card as it is.` })
      }
    }
    if (inserts.length) {
      const { error: insErr } = await supabase.from('ukweli_learn').upsert(inserts, { onConflict: 'ext_id', ignoreDuplicates: true })
      if (insErr) failed.push(insErr.message); else queued += inserts.length
    }
  }
  if (queued) await sendLearnDigest(`Kiswahili and Sheng versions of ${Math.round(queued / 2)} Learn video(s) already live in English are waiting for review.`)
  return json({ ok: failed.length === 0 || queued > 0, mode: 'translate_existing', videos: todo.length, drafts_queued: queued, failed }, 200)
}

async function sendLearnDigest(line: string, titles: string[] = []) {
  if (!RESEND_KEY || !ALERT_TO) return
  const esc = (x: string) => (x || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const html = `<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px">
    <div style="background:#00826F;padding:16px 22px;border-radius:12px 12px 0 0"><p style="margin:0;color:#fff;font-size:12px;font-weight:800;letter-spacing:.08em">UKWELI LEARN · VIDEOS TO REVIEW</p></div>
    <div style="background:#fff;border:1px solid #e4e4e7;border-top:none;border-radius:0 0 12px 12px;padding:22px;font-size:14px;line-height:1.6;color:#18181b">
      <p>${esc(line)}</p>${titles.length ? `<ul style="padding-left:18px">${titles.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      <p><a href="${ADMIN_URL}" style="color:#00826F;font-weight:700">Open the admin app</a> → Learn desk → “Waiting for review”. Watch the video and check the Sheng before approving.</p>
    </div></div>`
  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: `Bearer ${RESEND_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: ALERT_FROM, to: [ALERT_TO], subject: 'Ukweli Learn: videos waiting for review', html }),
    })
  } catch (e) { console.error('imara-scanner digest:', String(e)) }
}

Deno.serve(async (req: Request) => {
  try {
    // POST {"source":"api"} skips RSS, to check the YouTube key works.
    const body = await req.json().catch(() => ({}))
    const forceApi = body?.source === 'api'
    if (body?.mode === 'translate_existing') return await translateExisting()
    const errors: string[] = []
    let source = 'rss'
    let videos = forceApi ? null : await fromRSS(errors)
    if (!videos) { source = 'api'; videos = await fromDataAPI(errors) }
    if (!videos) return json({ ok: false, error: 'all sources failed', errors }, 200)

    // With Claude available it judges relevance itself (the keyword list missed
    // titles like "Can you break up and still be friends"); otherwise the keyword
    // gate decides. Only videos never stored before (live, pending, skipped) are new.
    const candidates = videos.filter(v => v.id && v.title && (ANTHROPIC_KEY ? true : isSRHR(`${v.title} ${v.description || ''}`)))
    const extIds = candidates.map(v => `imara-${v.id}`)
    const { data: known } = extIds.length
      ? await supabase.from('ukweli_learn').select('ext_id').in('ext_id', extIds)
      : { data: [] as any[] }
    const knownSet = new Set((known || []).map((k: any) => k.ext_id))
    const fresh = candidates.filter(v => !knownSet.has(`imara-${v.id}`)).slice(0, MAX_NEW_PER_RUN)

    let queued = 0, skipped = 0
    const queuedTitles: string[] = []
    for (const v of fresh) {
      const ext = `imara-${v.id}`
      const ai = await enrich(v)
      const base = {
        group_key: ext, color: '#00C2A8', emoji: '▶', points: [], sort_order: 60,
        media_url: `https://www.youtube.com/watch?v=${v.id}`, media_type: 'embed', active: false,
      }
      let rows: any[]
      if (!ai) {
        // AI unavailable: still queue the raw card for a human, never publish it.
        rows = [{ ...base, ext_id: ext, language: 'en', title: v.title.slice(0, 200), topic: classifyTopic(v.title), intro: 'From Imara TV.',
          auto_status: 'pending', auto_note: 'AI check failed — title and topic are from YouTube as-is. Fix them before approving.' }]
      } else if (ai.fits === false) {
        // Remember it so it isn't checked again; hidden from the queue and the app.
        rows = [{ ...base, ext_id: ext, language: 'en', title: v.title.slice(0, 200), topic: null, intro: null,
          auto_status: 'skipped', auto_note: clip(ai.why, 300) || 'Not SRHR content' }]
        skipped++
      } else {
        const topic = LEARN_TOPICS.includes(ai.topic) ? ai.topic : null
        const note = [clip(ai.why, 300), `YouTube title: “${v.title}”`].filter(Boolean).join(' · ')
        rows = (['en', 'sw', 'sheng'] as const).map(l => ({
          ...base, ext_id: l === 'en' ? ext : `${ext}-${l}`, language: l, topic,
          title: clip(ai[l]?.title, 200) || clip(ai.en?.title, 200) || v.title.slice(0, 200),
          intro: clip(ai[l]?.intro, 600) || clip(ai.en?.intro, 600) || 'From Imara TV.',
          auto_status: 'pending', auto_note: note,
        }))
      }
      const { error } = await supabase.from('ukweli_learn').upsert(rows, { onConflict: 'ext_id', ignoreDuplicates: true })
      if (error) return json({ ok: false, error: error.message }, 200)
      if (rows[0].auto_status === 'pending') { queued++; queuedTitles.push(rows[0].title) }
    }
    if (queued) await sendLearnDigest(`${queued} new Imara TV video(s) are waiting for review, each in English, Kiswahili and Sheng.`, queuedTitles)
    return json({ ok: true, source, seen: videos.length, candidates: candidates.length, new: fresh.length, queued_for_review: queued, skipped_not_srhr: skipped, retried: errors }, 200)
  } catch (e) {
    return json({ ok: false, error: String((e as any)?.message || e) }, 200)
  }
})

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}
