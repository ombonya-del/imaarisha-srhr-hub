// ── Voice notes for Uliza ─────────────────────────────────────────────────────
// Records a real audio clip in the browser (works on Android Chrome and iPhone
// Safari 14.3+). Nothing is uploaded until the person taps Send; the clip then
// goes to the PRIVATE uliza-voice bucket that only admins can open, and the
// server turns it into text for the health team.
export const VOICE_MAX_SEC = 120

export function recordingSupported() {
  return typeof window !== 'undefined' && !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder)
}

function pickMime() {
  const opts = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']
  try { return opts.find(t => MediaRecorder.isTypeSupported(t)) || '' } catch { return '' }
}

// Starts recording. Resolves to a stop() function, or throws ('denied' | 'failed').
// onTick(seconds) every second; onDone({ blob, url, seconds }) once stopped
// (by stop(), or automatically at VOICE_MAX_SEC).
export async function startRecording({ onTick, onDone }) {
  let stream
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
  } catch (e) { throw new Error(e?.name === 'NotAllowedError' ? 'denied' : 'failed') }
  const mime = pickMime()
  let rec
  try { rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 48000 } : undefined) }
  catch { stream.getTracks().forEach(t => t.stop()); throw new Error('failed') }
  const chunks = []
  const t0 = Date.now()
  let secs = 0
  const timer = setInterval(() => {
    secs = Math.floor((Date.now() - t0) / 1000)
    onTick?.(secs)
    if (secs >= VOICE_MAX_SEC) stop()
  }, 250)
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data) }
  rec.onstop = () => {
    clearInterval(timer)
    stream.getTracks().forEach(t => t.stop())
    const type = (rec.mimeType || mime || 'audio/webm')
    const blob = new Blob(chunks, { type })
    const seconds = Math.max(1, Math.round((Date.now() - t0) / 1000))
    onDone?.(blob.size ? { blob, url: URL.createObjectURL(blob), seconds } : null)
  }
  rec.start(1000)
  function stop() { try { if (rec.state !== 'inactive') rec.stop() } catch {} }
  return stop
}

const extFor = (type) => /mp4|m4a|aac/.test(type) ? 'm4a' : /ogg/.test(type) ? 'ogg' : 'webm'
const baseType = (type) => {
  const t = String(type || '').split(';')[0].trim()
  if (/mp4|m4a|aac/.test(t)) return 'audio/mp4'
  if (/ogg/.test(t)) return 'audio/ogg'
  return 'audio/webm'
}

export async function uploadVoice(sb, blob) {
  const id = (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2))
  const path = `q/${id}.${extFor(blob.type)}`
  const { error } = await sb.storage.from('uliza-voice').upload(path, blob, { contentType: baseType(blob.type), upsert: false })
  if (error) throw error
  return path
}

export const fmtSecs = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
