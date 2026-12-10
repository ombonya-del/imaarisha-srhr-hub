import { useState, useEffect, useRef, useMemo } from 'react'
import { sb, timeAgo, cleanText } from './lib/supabase'
import { TurnstileWidget, tsInsert, resetTurnstile } from './lib/turnstile'
import { useLang, LANGS } from './lib/i18n'
import { LEARN } from './lib/learn'
import { KENYA_COUNTIES, FACILITY_TYPES, FACILITIES_FALLBACK, ATTRIBUTES } from './lib/fika'
import { cleanPhoto, uploadPhoto, speechSupported, startDictation } from './lib/photo'
import { recordingSupported, startRecording, uploadVoice, fmtSecs, VOICE_MAX_SEC } from './lib/voice'
import { useHashRoute, useSessionState, clearSessionDrafts, useScrollToItem, newQuestionCode, normCode, prettyCode, loadSavedCodes, saveCode, forgetSavedCodes } from './lib/persist'
import { notifyWhenAnswered, pushSupported } from './lib/push'
import KenyaMap from './KenyaMap'
import { startTracking, track, getCounty, setCounty as saveCounty, feedbackContext } from './lib/track'
import { KnowledgeCheck, useImaarishaMedia, MediaRow } from './CampaignMedia'

// ── Ukweli — youth-facing PWA. No accounts, no names, quick exit. ─────────────
// Identity: evergreen + sophisticated. Deep forest base gives cards real
// figure-ground contrast; spring-green signals youth/growth; coral & gold add
// energy. Mobile-first (bottom nav) with a responsive desktop top nav.
const Y = {
  // Colours are CSS variables so the light/dark toggle can swap them; the
  // values for each theme live in THEME_CSS below.
  bg:    'var(--uk-bg)',     // deep evergreen / soft mint paper
  card:  'var(--uk-card)',   // elevated surface
  card2: 'var(--uk-card2)',  // lighter surface
  line:  'var(--uk-line)',
  green: 'var(--uk-green)',  // spring green — primary, youthful
  teal:  'var(--uk-teal)',
  coral: 'var(--uk-coral)',
  gold:  'var(--uk-gold)',
  rose:  'var(--uk-rose)',   // alert accent — the Trending / disinfo tab
  txt:   'var(--uk-txt)',
  mut:   'var(--uk-mut)',
  on:    'var(--uk-on)',     // text on a filled accent button
  glass: 'var(--uk-glass)',  // translucent header / bottom nav
  glass2:'var(--uk-glass2)',
  tint:  'var(--uk-tint)',   // faint fill (chips, segmented controls)
  dim:   'var(--uk-dim)',    // unlit stars
  tag:   'var(--uk-tag)',   // brand strapline — white on the bold dark palettes
  disp:  "'Space Grotesk', system-ui, sans-serif",
  sans:  "'Plus Jakarta Sans', system-ui, sans-serif",
}

// Constant black header — same in every theme & mode; controls read light-on-black.
const HDR = { bg:'#0A0C0B', txt:'#F2F5F0', mut:'#8A9893', line:'rgba(255,255,255,0.14)', tint:'rgba(255,255,255,0.08)' }


// ── Light / dark themes ───────────────────────────────────────────────────────
// Dark is the original evergreen look. Light uses deeper accents so text and
// icons keep at least 4.5:1 contrast on the pale background.
const THEME_CSS = `
  :root, [data-uk-theme="dark"] {
    --uk-bg:#0A2620; --uk-card:#0F3329; --uk-card2:#17463A; --uk-line:rgba(214,243,230,0.12);
    --uk-green:#3FE0A0; --uk-teal:#2FD0C4; --uk-coral:#FF6F61; --uk-gold:#F2C75C; --uk-rose:#FF5C8A;
    --uk-txt:#F1F5EE; --uk-mut:#88AE9D; --uk-on:#06241C; --uk-tag:#3FE0A0;
    --uk-glass:rgba(10,38,32,0.82); --uk-glass2:rgba(10,38,32,0.95);
    --uk-tint:rgba(255,255,255,0.06); --uk-dim:rgba(255,255,255,0.2); --uk-scroll:#1d4a3c;
    --uk-glow1:rgba(47,208,196,0.18); --uk-glow2:rgba(63,224,160,0.14); --uk-glow3:rgba(255,111,97,0.12);
    --uk-map0:#15352B; --uk-map1:#1F6B4F; --uk-map2:#2F9E74; --uk-map3:#3FE0A0; --uk-map-edge:#0A2620;
    --uk-map-ink:#F1F5EE; --uk-map-ink-hi:#06241C;
    color-scheme: dark;
  }
  [data-uk-theme="light"] {
    --uk-bg:#F3F8F4; --uk-card:#FFFFFF; --uk-card2:#E6F0E9; --uk-line:rgba(10,38,32,0.13);
    --uk-green:#0B8459; --uk-teal:#0A7A73; --uk-coral:#C23B2A; --uk-gold:#8F6200; --uk-rose:#BF2A5E;
    --uk-txt:#10261F; --uk-mut:#4A675B; --uk-on:#FFFFFF; --uk-tag:#0B8459;
    --uk-glass:rgba(243,248,244,0.86); --uk-glass2:rgba(255,255,255,0.96);
    --uk-tint:rgba(10,38,32,0.05); --uk-dim:rgba(10,38,32,0.18); --uk-scroll:#B7CEC0;
    --uk-glow1:rgba(10,122,115,0.09); --uk-glow2:rgba(11,132,89,0.08); --uk-glow3:rgba(194,59,42,0.06);
    --uk-map0:#DDE9E1; --uk-map1:#A6D4BD; --uk-map2:#4FB088; --uk-map3:#0B8459; --uk-map-edge:#FFFFFF;
    --uk-map-ink:#10261F; --uk-map-ink-hi:#FFFFFF;
    color-scheme: light;
  }
  [data-uk-palette="ink"][data-uk-theme="dark"] {
    --uk-bg:#0E1016; --uk-card:#171A24; --uk-card2:#20242F; --uk-line:rgba(255,255,255,.10); --uk-green:#D4537E; --uk-teal:#8A93D6; --uk-coral:#FF6F61; --uk-gold:#8A93D6; --uk-rose:#D4537E; --uk-txt:#ECEDF2; --uk-mut:#868CA0; --uk-on:#0E1016; --uk-tag:#FFFFFF; --uk-glass:rgba(14,16,22,0.82); --uk-glass2:rgba(14,16,22,0.96); --uk-tint:rgba(255,255,255,0.06); --uk-dim:rgba(255,255,255,0.2); --uk-scroll:#20242F; --uk-glow1:rgba(138,147,214,0.16); --uk-glow2:rgba(212,83,126,0.14); --uk-glow3:rgba(255,111,97,0.12); --uk-map0:#20242F; --uk-map1:#5F344B; --uk-map2:#9E4566; --uk-map3:#D4537E; --uk-map-edge:#0E1016; --uk-map-ink:#ECEDF2; --uk-map-ink-hi:#0E1016;
    color-scheme: dark;
  }
  [data-uk-palette="ink"][data-uk-theme="light"] {
    --uk-bg:#F6F4F8; --uk-card:#FFFFFF; --uk-card2:#ECEAF2; --uk-line:rgba(14,16,22,.12); --uk-green:#B13463; --uk-teal:#4A54A6; --uk-coral:#C23B2A; --uk-gold:#4A54A6; --uk-rose:#B13463; --uk-txt:#16181F; --uk-mut:#5A6072; --uk-on:#FFFFFF; --uk-tag:#16181F; --uk-glass:rgba(246,244,248,0.82); --uk-glass2:rgba(246,244,248,0.96); --uk-tint:rgba(10,20,30,0.05); --uk-dim:rgba(10,20,30,0.18); --uk-scroll:#ECEAF2; --uk-glow1:rgba(74,84,166,0.16); --uk-glow2:rgba(177,52,99,0.14); --uk-glow3:rgba(194,59,42,0.12); --uk-map0:#ECEAF2; --uk-map1:#D7AAC0; --uk-map2:#C36B8E; --uk-map3:#B13463; --uk-map-edge:#F6F4F8; --uk-map-ink:#16181F; --uk-map-ink-hi:#FFFFFF;
    color-scheme: light;
  }
  [data-uk-palette="aubergine"][data-uk-theme="dark"] {
    --uk-bg:#171020; --uk-card:#221733; --uk-card2:#2C2040; --uk-line:rgba(255,255,255,.10); --uk-green:#DE7350; --uk-teal:#C98BA6; --uk-coral:#FF6F61; --uk-gold:#C98BA6; --uk-rose:#DE7350; --uk-txt:#F1EAF1; --uk-mut:#9B8CA6; --uk-on:#171020; --uk-tag:#FFFFFF; --uk-glass:rgba(23,16,32,0.82); --uk-glass2:rgba(23,16,32,0.96); --uk-tint:rgba(255,255,255,0.06); --uk-dim:rgba(255,255,255,0.2); --uk-scroll:#2C2040; --uk-glow1:rgba(201,139,166,0.16); --uk-glow2:rgba(222,115,80,0.14); --uk-glow3:rgba(255,111,97,0.12); --uk-map0:#2C2040; --uk-map1:#6A3D46; --uk-map2:#A95A4B; --uk-map3:#DE7350; --uk-map-edge:#171020; --uk-map-ink:#F1EAF1; --uk-map-ink-hi:#171020;
    color-scheme: dark;
  }
  [data-uk-palette="aubergine"][data-uk-theme="light"] {
    --uk-bg:#F8F4F6; --uk-card:#FFFFFF; --uk-card2:#F0E9EF; --uk-line:rgba(23,16,32,.12); --uk-green:#BE4F2B; --uk-teal:#A4476B; --uk-coral:#C23B2A; --uk-gold:#A4476B; --uk-rose:#BE4F2B; --uk-txt:#241A2E; --uk-mut:#6E6076; --uk-on:#FFFFFF; --uk-tag:#241A2E; --uk-glass:rgba(248,244,246,0.82); --uk-glass2:rgba(248,244,246,0.96); --uk-tint:rgba(10,20,30,0.05); --uk-dim:rgba(10,20,30,0.18); --uk-scroll:#F0E9EF; --uk-glow1:rgba(164,71,107,0.16); --uk-glow2:rgba(190,79,43,0.14); --uk-glow3:rgba(194,59,42,0.12); --uk-map0:#F0E9EF; --uk-map1:#DEB3AA; --uk-map2:#CD7D66; --uk-map3:#BE4F2B; --uk-map-edge:#F8F4F6; --uk-map-ink:#241A2E; --uk-map-ink-hi:#FFFFFF;
    color-scheme: light;
  }
  [data-uk-palette="slate"][data-uk-theme="dark"] {
    --uk-bg:#14161C; --uk-card:#1E212A; --uk-card2:#282C37; --uk-line:rgba(255,255,255,.10); --uk-green:#CE6F84; --uk-teal:#6FA39F; --uk-coral:#FF6F61; --uk-gold:#6FA39F; --uk-rose:#CE6F84; --uk-txt:#ECEEF2; --uk-mut:#868C98; --uk-on:#14161C; --uk-tag:#FFFFFF; --uk-glass:rgba(20,22,28,0.82); --uk-glass2:rgba(20,22,28,0.96); --uk-tint:rgba(255,255,255,0.06); --uk-dim:rgba(255,255,255,0.2); --uk-scroll:#282C37; --uk-glow1:rgba(111,163,159,0.16); --uk-glow2:rgba(206,111,132,0.14); --uk-glow3:rgba(255,111,97,0.12); --uk-map0:#282C37; --uk-map1:#624352; --uk-map2:#9C5B6D; --uk-map3:#CE6F84; --uk-map-edge:#14161C; --uk-map-ink:#ECEEF2; --uk-map-ink-hi:#14161C;
    color-scheme: dark;
  }
  [data-uk-palette="slate"][data-uk-theme="light"] {
    --uk-bg:#F5F6F8; --uk-card:#FFFFFF; --uk-card2:#EAECF0; --uk-line:rgba(20,22,28,.12); --uk-green:#B14E63; --uk-teal:#2F7D77; --uk-coral:#C23B2A; --uk-gold:#2F7D77; --uk-rose:#B14E63; --uk-txt:#16181C; --uk-mut:#5A6070; --uk-on:#FFFFFF; --uk-tag:#16181C; --uk-glass:rgba(245,246,248,0.82); --uk-glass2:rgba(245,246,248,0.96); --uk-tint:rgba(10,20,30,0.05); --uk-dim:rgba(10,20,30,0.18); --uk-scroll:#EAECF0; --uk-glow1:rgba(47,125,119,0.16); --uk-glow2:rgba(177,78,99,0.14); --uk-glow3:rgba(194,59,42,0.12); --uk-map0:#EAECF0; --uk-map1:#D6B5BF; --uk-map2:#C27D8D; --uk-map3:#B14E63; --uk-map-edge:#F5F6F8; --uk-map-ink:#16181C; --uk-map-ink-hi:#FFFFFF;
    color-scheme: light;
  }
`

// Saved choice wins; otherwise follow the phone's own light/dark setting.
const PALETTES = [
  { id:'evergreen', bg:'#0A2620', pri:'#3FE0A0', name:'Classic' },
  { id:'ink',       bg:'#0E1016', pri:'#D4537E', name:'Ink & Berry' },
  { id:'aubergine', bg:'#171020', pri:'#DE7350', name:'Aubergine & Ember' },
  { id:'slate',     bg:'#14161C', pri:'#CE6F84', name:'Slate & Dusty Rose' },
]
const LANG_NAMES = { en:'English', sw:'Kiswahili', sheng:'Sheng' }

// Small chevron for the header's dropdown buttons (points up while open).
function Caret({ open }) {
  return <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"
    aria-hidden="true" style={{ transform: open ? 'rotate(180deg)' : 'none', transition:'transform .15s ease' }}><path d="M6 9l6 6 6-6"/></svg>
}
function usePalette() {
  const saved = () => { try { return localStorage.getItem('ukweli_palette') } catch { return null } }
  const [palette, setPaletteState] = useState(() => saved() || 'evergreen')
  useEffect(() => {
    document.documentElement.setAttribute('data-uk-palette', palette)
  }, [palette])
  const setPalette = (id) => { try { localStorage.setItem('ukweli_palette', id) } catch {} ; setPaletteState(id) }
  return [palette, setPalette]
}

function useTheme() {
  const saved = () => { try { return localStorage.getItem('ukweli_theme') } catch { return null } }
  const system = () => (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark')
  const [theme, setThemeState] = useState(() => saved() || system())
  useEffect(() => {
    document.documentElement.setAttribute('data-uk-theme', theme)
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.setAttribute('content', theme === 'light' ? '#F3F8F4' : '#0A2620')
  }, [theme])
  useEffect(() => {
    if (saved() || !window.matchMedia) return
    const mq = window.matchMedia('(prefers-color-scheme: light)')
    const on = () => { if (!saved()) setThemeState(mq.matches ? 'light' : 'dark') }
    mq.addEventListener?.('change', on)
    return () => mq.removeEventListener?.('change', on)
  }, [])
  const toggle = () => setThemeState(t => {
    const n = t === 'light' ? 'dark' : 'light'
    try { localStorage.setItem('ukweli_theme', n) } catch {}
    return n
  })
  return [theme, toggle]
}

function ThemeIcon({ theme, size = 16 }) {
  // shows what you'll switch TO: a moon in light mode, a sun in dark mode
  return theme === 'light'
    ? <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>
    : <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
}

// Lightning "asterisk" — the spark that differentiates Ukweli from the calm hub mark
function Bolt({ size = 12, color = '#F2C75C' }) {
  return (
    <svg width={size} height={size * 1.5} viewBox="0 0 12 18" fill="none"
      style={{ marginLeft:2, marginTop:-1 }} aria-hidden="true">
      <path d="M7 0 L1 9.5 H5 L4 18 L11 7 H6.5 Z" style={{ fill: color }}/>
    </svg>
  )
}

// Myths live inside Trending (myths trend too): #myths still works and lights up the Trending tab.
const TABS = [['ask','ask'],['disinfo','disinfo'],['realtalk','realtalk'],['learn','learn'],['fika','fika']]
const navOn = (tab, id) => tab === id || (id === 'disinfo' && tab === 'myths')
// One accent for navigation (house style: restrained palette, not a rainbow).
const TAB_ACCENT = { ask: Y.green, myths: Y.green, disinfo: Y.green, realtalk: Y.green, learn: Y.green, fika: Y.green }

// Simple line icons — replace the emoji that made the app read as templated.
const ICONS = {
  ask:    'M4 5h16v11H9l-5 4z',
  myths:  'M13 2 4 14h7l-1 8 9-12h-7z',
  disinfo:'M5 21V4m0 0h11l-2 4 2 4H5',
  realtalk:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM10 8.5v7l6-3.5z',
  learn:  'M3 5h6a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H3zM21 5h-6a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h7z',
  fika:   'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zm0-8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  mic:    'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  key:    'M7.5 15a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7zM11 11.5h10M18 11.5v3M21 11.5v2',
  lock:   'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  phone:  'M6 3c1 0 1.6.4 2 1.4l1 2.4c.3.8.1 1.4-.5 2l-1 .9a12 12 0 0 0 4.3 4.3l.9-1c.6-.6 1.2-.8 2-.5l2.4 1c1 .4 1.4 1 1.4 2 0 2.5-2.2 3.9-4.4 3.3C9.4 20.7 3.3 14.6 2.7 8.4 2.3 6.2 3.5 4 6 3z',
  bell:   'M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
}
function Icon({ name, size = 18, color = 'currentColor', style }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink:0, verticalAlign:'-3px', ...style }}>
      <path d={ICONS[name]}/>
    </svg>
  )
}
const ghostBtn = { display:'inline-flex', alignItems:'center', gap:7, fontFamily:Y.disp, fontSize:13, fontWeight:600,
  padding:'8px 12px', borderRadius:12, border:`1px solid ${Y.line}`, background:'transparent', color:Y.txt, cursor:'pointer' }
// Ask-form attachment buttons: neutral pill, bold solid-colour icon (option C, Dec 2026).
// Mic is always the app's red (coral); photo follows each theme's secondary (teal slot).
const pillBtn = { display:'inline-flex', alignItems:'center', gap:9, fontFamily:Y.disp, fontSize:13.5, fontWeight:700,
  padding:'5px 14px 5px 5px', borderRadius:999, border:`1px solid ${Y.line}`, background:Y.card2, color:Y.txt, cursor:'pointer', minHeight:44 }
function IconDot({ name, color, live }) {
  return (
    <span aria-hidden="true" className={live ? 'uk-pulse' : undefined} style={{ width:34, height:34, borderRadius:'50%', background:color,
      color:Y.on, display:'inline-flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
      <Icon name={name} size={17}/>
    </span>
  )
}
const MYTH_COLORS = [Y.coral, Y.green, Y.teal, Y.gold]
const navLabel = (tr, id) => tr(id === 'ask' ? 'ask_anon' : id === 'fika' ? 'fika_nav' : id)

export default function App() {
  const { tr, lang, setLang } = useLang()
  const [theme, toggleTheme] = useTheme()
  const [palette, setPalette] = usePalette()
  const [fbOpen, setFbOpen] = useState(false)
  // Mobile header dropdowns (Dec 2026, option D): 'pal' | 'lang' | null
  const [menu, setMenu] = useState(null)
  useEffect(() => {
    if (!menu) return
    const onKey = (e) => { if (e.key === 'Escape') setMenu(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menu])
  const [fbSent, setFbSent] = useState(false)
  // Tab + open item live in the URL hash so the reader keeps their place.
  const [route, go] = useHashRoute()
  const tab = route.tab
  const setTab = (id) => { setMenu(null); go(id); window.scrollTo(0, 0) }
  const itemProps = { item: route.item, setItem: (it) => go(tab, it, { replace: true }) }

  // Anonymous usage analytics (see lib/track.js): a 'view' when the tab changes,
  // an 'open' when an item (myth card, topic, county…) is opened.
  useEffect(() => { startTracking() }, [])
  const lastTab = useRef(null)
  useEffect(() => {
    if (route.tab !== lastTab.current) { lastTab.current = route.tab; track('view', { tab: route.tab }) }
    if (route.item) track('open', { tab: route.tab, item: route.item })
  }, [route.tab, route.item])
  const [isDesktop, setIsDesktop] = useState(() => typeof window !== 'undefined' && window.innerWidth >= 900)
  // Campaign media used to sit in Learn — older share links (#learn/m-<slug>) now open Real Talk.
  useEffect(() => {
    if (route.tab === 'learn' && route.item && route.item.startsWith('m-')) go('realtalk', route.item, { replace:true })
  }, [route.tab, route.item])

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 900px)')
    const fn = e => setIsDesktop(e.matches)
    mq.addEventListener('change', fn)
    return () => mq.removeEventListener('change', fn)
  }, [])

  const quickExit = () => {
    clearSessionDrafts()   // drop any half-typed question before leaving
    try { history.replaceState(null, '', '/') } catch {}
    try { window.location.replace('https://www.google.com/search?q=weather+nairobi') } catch {}
  }
  const maxW = isDesktop ? 900 : 480

  return (
    <div style={{ background:Y.bg, minHeight:'100vh', fontFamily:Y.sans, color:Y.txt, position:'relative', overflowX:'hidden' }}>
      <style>{THEME_CSS + `
        * { -webkit-tap-highlight-color: transparent; box-sizing: border-box; }
        body { margin:0; background:${Y.bg};
          background-image:
            radial-gradient(640px 440px at 108% -6%, var(--uk-glow1), transparent 60%),
            radial-gradient(520px 380px at -8% 2%, var(--uk-glow2), transparent 62%),
            radial-gradient(620px 460px at 50% 118%, var(--uk-glow3), transparent 60%);
          background-attachment: fixed; transition: background-color .2s ease; }
        ::-webkit-scrollbar { width:8px } ::-webkit-scrollbar-thumb { background:var(--uk-scroll); border-radius:4px }
        @keyframes pop { from { transform: translateY(4px); opacity:0 } to { transform:none; opacity:1 } }
        .uk-card { animation: pop .2s ease; }
        @media (prefers-reduced-motion: reduce) { .uk-card { animation: none } .uk-press { transition: none } }
        .uk-press { transition: transform .12s ease, box-shadow .15s ease, background .15s ease; }
        .uk-press:active { transform: scale(.985); }
        @keyframes uk-pulse { 0%{ box-shadow:0 0 0 0 rgba(255,122,107,.65) } 70%{ box-shadow:0 0 0 12px rgba(255,122,107,0) } 100%{ box-shadow:0 0 0 0 rgba(255,122,107,0) } }
        .uk-pulse { animation: uk-pulse 1.5s infinite; }
        @keyframes uk-pulse-teal { 0%{ box-shadow:0 0 0 0 rgba(84,199,199,.6) } 70%{ box-shadow:0 0 0 12px rgba(84,199,199,0) } 100%{ box-shadow:0 0 0 0 rgba(84,199,199,0) } }
        .uk-pulse-teal { animation: uk-pulse-teal 1.8s infinite; }
        @media (prefers-reduced-motion: reduce) { .uk-pulse, .uk-pulse-teal { animation: none } }
        .uk-navlink { transition: color .15s ease, border-color .15s ease; }
        /* small phones: the one-row header (logo, name, colour ▾, language ▾, light/dark, exit) */
        @media (max-width: 380px) {
          .uk-word { font-size: 18px !important; }
          .uk-logo { height: 30px !important; width: auto; }
          .uk-sub { font-size: 8px !important; letter-spacing: .12em !important; }
        }
        @media (max-width: 340px) {
          .uk-logo { display: none !important; }
        }
      `}</style>

      {/* identity stripe */}
      <div style={{ position:'fixed', top:0, left:0, right:0, height:3, zIndex:30,
        background:`linear-gradient(90deg, ${Y.green} 0%, ${Y.teal} 50%, ${Y.coral} 100%)` }}/>

      {/* Top bar */}
      <header style={{ position:'sticky', top:3, zIndex:10, background:HDR.bg,
        borderBottom:`1px solid ${HDR.line}` }}>
        <div style={{ maxWidth:maxW, margin:'0 auto', padding: isDesktop?'12px 16px':'8px 4px 8px 12px', position:'relative',
          display:'flex', alignItems:'center', justifyContent:'space-between', gap: isDesktop?12:8 }}>
          <div style={{ display:'flex', alignItems:'center', gap: isDesktop?11:8, minWidth:0, flexShrink: isDesktop?0:1 }}>
            <img className="uk-logo" src="/logo-mark.png" alt="Imaarisha" height={isDesktop?36:34}
              style={{ display:'block', flexShrink:0, filter:'drop-shadow(0 2px 8px rgba(0,0,0,0.35))' }}/>
            <div style={{ display:'flex', flexDirection:'column', lineHeight:1, minWidth:0 }}>
              <span className="uk-word" style={{ fontFamily:Y.disp, fontSize: isDesktop?21:21, fontWeight: isDesktop?600:700, letterSpacing:'-.02em', color:HDR.txt,
                display:'inline-flex', alignItems:'flex-start', whiteSpace:'nowrap' }}>
                Ukweli<span style={{ color:Y.green }}>SRHR</span>
                <Bolt size={isDesktop?11:10} color={Y.gold}/>
              </span>
              <span className="uk-sub" style={{ fontFamily:Y.sans, fontSize: isDesktop?9.5:9, fontWeight: isDesktop?700:800,
                letterSpacing: isDesktop?'.26em':'.18em', whiteSpace:'nowrap',
                textTransform:'uppercase', color:'#FFFFFF', marginTop:5 }}>{tr('brand_sub')}</span>
            </div>
          </div>

          {/* Desktop inline nav */}
          {isDesktop && (
            <nav style={{ display:'flex', gap:7, flex:1, justifyContent:'center' }}>
              {TABS.map(([id,icon]) => {
                const on = navOn(tab, id), acc = TAB_ACCENT[id]
                return (
                  <button key={id} onClick={()=>setTab(id)} className="uk-navlink uk-press"
                    style={{ fontFamily:Y.disp, fontSize:14.5, fontWeight:600, padding:'9px 14px', borderRadius:12,
                      border:'none', cursor:'pointer', letterSpacing:'.01em', whiteSpace:'nowrap',
                      background: on ? acc : 'transparent', color: on ? Y.on : Y.mut,
                      boxShadow:'none' }}>
                    <Icon name={icon} size={16} style={{ marginRight:7 }}/>{navLabel(tr, id)}
                  </button>
                )
              })}
            </nav>
          )}

          {isDesktop && (
          <div className="uk-hdr-r" style={{ display:'flex', alignItems:'center', gap: isDesktop?8:4, flexShrink:0 }}>
            <div className="uk-palrow" role="group" aria-label={tr('theme_pick') || 'Choose colour theme'}
              style={{ display:'flex', alignItems:'center', gap: isDesktop?6:4, marginRight:2 }}>
              {PALETTES.map(pl => {
                const on = palette === pl.id
                return (
                  <button key={pl.id} onClick={()=>setPalette(pl.id)} className="uk-press uk-dot"
                    aria-label={pl.id} aria-pressed={on} title={pl.id.charAt(0).toUpperCase()+pl.id.slice(1)}
                    style={{ width: isDesktop?16:12, height: isDesktop?16:12, borderRadius:'50%', padding:0, cursor:'pointer', flexShrink:0,
                      background: pl.pri, border:`1px solid ${HDR.line}`,
                      outline: on ? `2px solid ${HDR.txt}` : 'none', outlineOffset: on ? '2px' : 0,
                      transition:'outline-color .12s' }} />
                )
              })}
            </div>
            <button onClick={toggleTheme} className="uk-press uk-themebtn"
              aria-label={tr(theme === 'light' ? 'theme_to_dark' : 'theme_to_light')} title={tr(theme === 'light' ? 'theme_to_dark' : 'theme_to_light')}
              style={{ display:'inline-flex', alignItems:'center', justifyContent:'center', width: isDesktop?32:24, height: isDesktop?32:24,
                borderRadius:'50%', border:`1px solid ${HDR.line}`, background:HDR.tint, color:HDR.txt, cursor:'pointer', flexShrink:0, padding:0 }}>
              <ThemeIcon theme={theme} size={isDesktop?16:13}/>
            </button>
            <div className="uk-langs" style={{ display:'flex', gap:2, background:HDR.tint, borderRadius:20,
              padding: isDesktop?3:2, border:`1px solid ${HDR.line}` }}>
              {LANGS.map(([code,label]) => (
                <button key={code} onClick={()=>setLang(code)}
                  style={{ fontFamily:Y.sans, fontSize: isDesktop?10.5:9, fontWeight:700,
                    padding: isDesktop?'4px 10px':'2px 6px', borderRadius:16, border:'none',
                    cursor:'pointer', background: lang===code?HDR.txt:'transparent', color: lang===code?HDR.bg:HDR.mut }}>{label}</button>
              ))}
            </div>
            <button onClick={quickExit} title={tr('exit_leave') || 'Leave this site instantly'} aria-label={tr('exit_leave') || 'Leave this site instantly'} className="uk-press uk-exit"
              style={{ fontFamily:Y.disp, fontSize: isDesktop?14:12, fontWeight:700, lineHeight:1,
                width: isDesktop?32:24, height: isDesktop?32:24, borderRadius:'50%', flexShrink:0, padding:0,
                display:'inline-flex', alignItems:'center', justifyContent:'center',
                border:`1px solid ${Y.coral}`, background:'transparent', color:Y.coral, cursor:'pointer' }}>
              ✕
            </button>
          </div>
          )}
          {!isDesktop && (() => {
            const pl = PALETTES.find(p => p.id === palette) || PALETTES[0]
            const chip = (open) => ({ height:44, padding:'0 8px', borderRadius:22, cursor:'pointer', display:'inline-flex', alignItems:'center',
              justifyContent:'center', gap:4, flexShrink:0, background:HDR.tint, color:HDR.txt, border:`1px solid ${open ? HDR.txt : HDR.line}` })
            const panel = (right, width) => ({ position:'absolute', top:'calc(100% - 4px)', right, width, zIndex:2, background:HDR.bg,
              border:`1px solid ${HDR.line}`, borderRadius:16, padding:6, display:'flex', flexDirection:'column', gap:2, boxShadow:'0 16px 32px rgba(0,0,0,.45)' })
            const item = (on) => ({ height:44, width:'100%', border:'none', borderRadius:10, cursor:'pointer', display:'flex', alignItems:'center', gap:10,
              padding:'0 10px', fontFamily:Y.sans, fontSize:14, fontWeight:700, textAlign:'left', color:HDR.txt, background: on ? 'rgba(255,255,255,.10)' : 'transparent' })
            const tick = (on) => <span aria-hidden="true" style={{ color:'#3FE0A0', opacity: on ? 1 : 0 }}>✓</span>
            return (
              <div style={{ display:'flex', alignItems:'center', gap:2, flexShrink:0 }}>
                <button onClick={()=>setMenu(m => m === 'pal' ? null : 'pal')} className="uk-press" aria-haspopup="menu" aria-expanded={menu === 'pal'}
                  aria-label={tr('theme_pick') || 'Choose colour theme'} style={{ ...chip(menu === 'pal'), minWidth:46 }}>
                  <span style={{ width:16, height:16, borderRadius:'50%', background:pl.pri }}/><Caret open={menu === 'pal'}/>
                </button>
                <button onClick={()=>setMenu(m => m === 'lang' ? null : 'lang')} className="uk-press" aria-haspopup="menu" aria-expanded={menu === 'lang'}
                  aria-label={`Language: ${LANG_NAMES[lang] || lang}`} style={{ ...chip(menu === 'lang'), minWidth:50 }}>
                  <span style={{ fontFamily:Y.sans, fontSize:11.5, fontWeight:800 }}>{(LANGS.find(l => l[0] === lang) || LANGS[0])[1]}</span><Caret open={menu === 'lang'}/>
                </button>
                <button onClick={toggleTheme} className="uk-press"
                  aria-label={tr(theme === 'light' ? 'theme_to_dark' : 'theme_to_light')} title={tr(theme === 'light' ? 'theme_to_dark' : 'theme_to_light')}
                  style={{ width:44, height:44, borderRadius:'50%', border:`1px solid ${HDR.line}`, background:HDR.tint, color:HDR.txt, cursor:'pointer',
                    display:'inline-flex', alignItems:'center', justifyContent:'center', padding:0, flexShrink:0 }}>
                  <ThemeIcon theme={theme} size={18}/>
                </button>
                <button onClick={quickExit} title={tr('exit_leave') || 'Leave this site instantly'} aria-label={tr('exit_leave') || 'Leave this site instantly'} className="uk-press"
                  style={{ width:44, height:44, border:'none', background:'transparent', padding:0, cursor:'pointer', flexShrink:0,
                    display:'inline-flex', alignItems:'center', justifyContent:'center' }}>
                  <span style={{ width:34, height:34, borderRadius:'50%', border:`1.5px solid ${Y.coral}`, color:Y.coral, display:'inline-flex',
                    alignItems:'center', justifyContent:'center', fontFamily:Y.disp, fontSize:15, fontWeight:700, lineHeight:1 }}>✕</span>
                </button>
                {menu && <button aria-label="Close menu" onClick={()=>setMenu(null)}
                  style={{ position:'fixed', inset:0, zIndex:1, border:'none', padding:0, background:'rgba(0,0,0,.3)', cursor:'default' }}/>}
                {menu === 'pal' && (
                  <div role="menu" aria-label={tr('theme_pick') || 'Choose colour theme'} style={panel(140, 220)}>
                    {PALETTES.map(p => (
                      <button key={p.id} role="menuitemradio" aria-checked={palette === p.id} style={item(palette === p.id)}
                        onClick={()=>{ setPalette(p.id); setMenu(null) }}>
                        <span style={{ width:20, height:20, borderRadius:'50%', background:p.pri, flexShrink:0 }}/>
                        <span style={{ flex:1 }}>{p.name}</span>{tick(palette === p.id)}
                      </button>
                    ))}
                  </div>
                )}
                {menu === 'lang' && (
                  <div role="menu" aria-label="Language" style={panel(92, 180)}>
                    {LANGS.map(([code]) => (
                      <button key={code} role="menuitemradio" aria-checked={lang === code} style={item(lang === code)}
                        onClick={()=>{ setLang(code); setMenu(null) }}>
                        <span style={{ flex:1 }}>{LANG_NAMES[code] || code}</span>{tick(lang === code)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )
          })()}
        </div>
      </header>

      <main style={{ maxWidth:maxW, margin:'0 auto', padding: isDesktop ? '26px 16px 60px' : '20px 16px 108px' }}>
        <p style={{ fontFamily:Y.sans, fontSize: isDesktop?16:14, color:Y.txt, opacity:.82, margin:'0 0 22px',
          lineHeight:1.6, fontWeight:500, maxWidth:560 }}>
          {tr('tagline')}
        </p>
        <CountyAsk tr={tr}/>
        <FeedbackStrip tr={tr} sent={fbSent} onOpen={()=>setFbOpen(true)}/>
        {lang === 'sheng' && <ShengBar tr={tr}/>}
        {tab === 'ask'   && <Uliza tr={tr} lang={lang} isDesktop={isDesktop} {...itemProps} />}
        {(tab === 'disinfo' || tab === 'myths') && <TrendSwitch tr={tr} tab={tab} setTab={setTab}/>}
        {tab === 'myths' && <Myths tr={tr} lang={lang} isDesktop={isDesktop} {...itemProps} />}
        {tab === 'disinfo' && <Disinfo tr={tr} lang={lang} isDesktop={isDesktop} {...itemProps} />}
        {tab === 'realtalk' && <RealTalk tr={tr} lang={lang} isDesktop={isDesktop} {...itemProps} />}
        {tab === 'learn' && <Learn tr={tr} lang={lang} isDesktop={isDesktop} {...itemProps} />}
        {tab === 'fika'  && <Fika  tr={tr} lang={lang} isDesktop={isDesktop} {...itemProps} />}
        <FeedbackPrompt tr={tr} sent={fbSent} onOpen={()=>setFbOpen(true)}/>
        {fbOpen && <FeedbackModal tr={tr} tab={tab} onClose={()=>setFbOpen(false)} onSent={()=>setFbSent(true)}/>}
        <div style={{ textAlign:'center', marginTop:30, paddingTop:14, borderTop:`1px solid ${Y.line}` }}>
          <a href="/privacy.html" target="_blank" rel="noopener noreferrer"
            style={{ fontFamily:Y.sans, fontSize:11, color:Y.mut, textDecoration:'none' }}>{tr('privacy')}</a>
        </div>
      </main>

      {/* Mobile bottom nav — chunky, each tab lights up in its own colour */}
      {!isDesktop && (
        <nav style={{ position:'fixed', bottom:0, left:'50%', transform:'translateX(-50%)', width:'100%', maxWidth:480,
          background:Y.glass2, backdropFilter:'blur(14px)', borderTop:`1px solid ${Y.line}`,
          display:'flex', justifyContent:'space-around', gap:5,
          padding:'8px 8px calc(8px + env(safe-area-inset-bottom))', zIndex:20 }}>
          {TABS.map(([id,icon]) => {
            const on = navOn(tab, id), acc = TAB_ACCENT[id]
            return (
              <button key={id} onClick={()=>setTab(id)} className="uk-press"
                style={{ flex:1, minWidth:0, cursor:'pointer', border:'none', borderRadius:14,
                  display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:4, padding:'8px 2px',
                  background: on ? acc : 'transparent', color: on ? Y.on : Y.mut,
                  boxShadow:'none' }}>
                <Icon name={icon} size={20}/>
                <span style={{ fontFamily:Y.disp, fontSize:10.5, fontWeight:600, whiteSpace:'nowrap', letterSpacing:'-.01em' }}>{navLabel(tr, id)}</span>
              </button>
            )
          })}
        </nav>
      )}
    </div>
  )
}

// ── Optional "where are you?" — one tap, asked once, skippable ──────────────
// Only the county is kept (on this device, and attached to anonymous usage
// counts); it powers the "where" in the partners' usage report.
function CountyAsk({ tr }) {
  const [state, setState] = useState(() => getCounty())   // null = not asked yet
  const [pick, setPick] = useState('')
  if (state) return null
  const done = (c) => { saveCounty(c); setState(c) }
  return (
    <div className="uk-card" style={{ background:Y.card, border:`1px solid ${Y.line}`, borderLeft:`3px solid ${Y.gold}`,
      borderRadius:14, padding:'12px 14px', margin:'0 0 20px', maxWidth:560 }}>
      <p style={{ fontFamily:Y.disp, fontSize:15, fontWeight:600, color:Y.txt, margin:0 }}>📍 {tr('county_q')}</p>
      <p style={{ fontFamily:Y.sans, fontSize:12, color:Y.mut, margin:'4px 0 10px', lineHeight:1.5 }}>{tr('county_why')}</p>
      <div style={{ display:'flex', gap:8, flexWrap:'wrap', alignItems:'center' }}>
        <select value={pick} onChange={e=>setPick(e.target.value)} aria-label={tr('county_pick')}
          style={{ flex:'1 1 170px', fontFamily:Y.sans, fontSize:13.5, padding:'9px 10px', borderRadius:10,
            border:`1px solid ${Y.line}`, background:Y.bg, color:Y.txt }}>
          <option value="">{tr('county_pick')}</option>
          {KENYA_COUNTIES.map(c => <option key={c} value={c}>{c}</option>)}
          <option value="Outside Kenya">{tr('county_outside')}</option>
        </select>
        <button onClick={()=>pick && done(pick)} disabled={!pick} className="uk-press"
          style={{ fontFamily:Y.disp, fontSize:13.5, fontWeight:600, padding:'9px 16px', borderRadius:10, border:'none',
            cursor: pick ? 'pointer' : 'default', background: pick ? Y.green : Y.card2, color: pick ? Y.on : Y.mut }}>
          {tr('county_save')}
        </button>
        <button onClick={()=>done('skip')} className="uk-press" style={{ ...ghostBtn, padding:'9px 12px' }}>{tr('county_skip')}</button>
      </div>
    </div>
  )
}

// ── "Tell us what you think" — in-app feedback for the test run ────────────
// A card at the foot of every section opens a short, optional form: a 1–5
// face rating and three short answers. Anonymous; saved via
// ukweli_feedback_submit() with the same context as the usage counts.
const FACES = ['😞', '🙁', '😐', '🙂', '😍']

// Slim reminder at the top of every section, so feedback is one tap away
// without scrolling to the bottom.
function FeedbackStrip({ tr, sent, onOpen }) {
  if (sent) return null
  return (
    <div style={{ display:'flex', alignItems:'center', gap:10, flexWrap:'wrap', margin:'0 0 18px', padding:'8px 10px 8px 14px',
      maxWidth:560, borderRadius:12, background:Y.card, border:`1px solid ${Y.line}`, borderLeft:`3px solid ${Y.teal}` }}>
      <span style={{ flex:'1 1 160px', fontFamily:Y.sans, fontSize:12.5, color:Y.txt, fontWeight:600 }}>🧪 {tr('fb_strip')}</span>
      <button onClick={onOpen} className="uk-press"
        style={{ fontFamily:Y.disp, fontSize:12.5, fontWeight:600, padding:'6px 12px', borderRadius:9, border:'none',
          cursor:'pointer', background:Y.teal, color:Y.on, whiteSpace:'nowrap' }}>💬 {tr('fb_button')}</button>
    </div>
  )
}

function FeedbackPrompt({ tr, sent, onOpen }) {
  return (
    <div className="uk-card" style={{ marginTop:28, background:Y.card, border:`1px solid ${Y.line}`, borderLeft:`3px solid ${Y.teal}`,
      borderRadius:14, padding:'14px 16px', display:'flex', alignItems:'center', gap:12, flexWrap:'wrap', maxWidth:560 }}>
      <div style={{ flex:'1 1 200px' }}>
        <p style={{ fontFamily:Y.disp, fontSize:15, fontWeight:600, color:Y.txt, margin:0 }}>
          {sent ? tr('fb_thanks_short') : tr('fb_title')}
        </p>
        {!sent && <p style={{ fontFamily:Y.sans, fontSize:12, color:Y.mut, margin:'3px 0 0', lineHeight:1.5 }}>{tr('fb_sub')}</p>}
      </div>
      {!sent && <button onClick={onOpen} className="uk-press"
        style={{ fontFamily:Y.disp, fontSize:13.5, fontWeight:600, padding:'9px 16px', borderRadius:10, border:'none',
          cursor:'pointer', background:Y.teal, color:Y.on }}>💬 {tr('fb_button')}</button>}
    </div>
  )
}

function FeedbackModal({ tr, tab, onClose, onSent }) {
  const [rating, setRating] = useState(0)
  const [liked, setLiked] = useState('')
  const [confusing, setConfusing] = useState('')
  const [missing, setMissing] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [sent, setSent] = useState(false)

  const submit = async () => {
    if (!rating && !liked.trim() && !confusing.trim() && !missing.trim()) { setMsg(tr('fb_need')); return }
    setBusy(true); setMsg('')
    const { data, error } = await sb.rpc('ukweli_feedback_submit', { p: {
      ...feedbackContext(), tab, rating: rating || null,
      liked: liked.trim(), confusing: confusing.trim(), missing: missing.trim(),
    } })
    setBusy(false)
    if (error) { setMsg(tr('fb_error')); return }
    if (data === 'limit') { setMsg(tr('fb_limit')); return }
    if (data === 'empty') { setMsg(tr('fb_need')); return }
    setSent(true); onSent?.()
  }

  const box = { width:'100%', boxSizing:'border-box', fontFamily:Y.sans, fontSize:13.5, color:Y.txt, background:Y.card2,
    border:`1px solid ${Y.line}`, borderRadius:12, padding:'10px 12px', outline:'none', minHeight:62, resize:'vertical', marginBottom:10 }
  const lab = { display:'block', fontFamily:Y.sans, fontSize:12.5, fontWeight:700, color:Y.txt, margin:'0 0 5px' }

  return (
    <div onClick={onClose} style={{ position:'fixed', inset:0, background:'rgba(4,18,14,0.7)', zIndex:50,
      display:'flex', alignItems:'center', justifyContent:'center', padding:16 }}>
      <div onClick={e=>e.stopPropagation()} role="dialog" aria-modal="true" aria-label={tr('fb_title')}
        style={{ background:Y.card, border:`1px solid ${Y.line}`, borderRadius:18, padding:22, width:'100%', maxWidth:440,
          maxHeight:'90vh', overflowY:'auto', boxShadow:'0 20px 50px rgba(0,0,0,0.5)' }}>
        {sent ? (
          <div style={{ textAlign:'center', padding:'10px 0' }}>
            <p style={{ fontSize:36, margin:'0 0 6px' }}>💚</p>
            <p style={{ fontFamily:Y.disp, fontSize:19, fontWeight:600, color:Y.txt, margin:'0 0 6px' }}>{tr('fb_thanks')}</p>
            <p style={{ fontFamily:Y.sans, fontSize:13, color:Y.mut, margin:'0 0 16px', lineHeight:1.5 }}>{tr('fb_thanks_sub')}</p>
            <button onClick={onClose} className="uk-press" style={{ ...ghostBtn }}>{tr('fb_close')}</button>
          </div>
        ) : <>
          <p style={{ fontFamily:Y.disp, fontSize:19, fontWeight:600, color:Y.txt, margin:'0 0 2px' }}>{tr('fb_title')}</p>
          <p style={{ fontFamily:Y.sans, fontSize:12, color:Y.mut, margin:'0 0 14px', lineHeight:1.5 }}>{tr('fb_privacy')}</p>

          <span style={lab}>{tr('fb_rate')}</span>
          <div style={{ display:'flex', gap:6, marginBottom:14 }} role="radiogroup" aria-label={tr('fb_rate')}>
            {FACES.map((f, i) => (
              <button key={i} onClick={()=>setRating(i + 1)} className="uk-press" role="radio" aria-checked={rating === i + 1}
                aria-label={`${i + 1} / 5`}
                style={{ fontSize:26, lineHeight:1, padding:'6px 8px', borderRadius:12, cursor:'pointer',
                  border:`1px solid ${rating === i + 1 ? Y.teal : Y.line}`, background: rating === i + 1 ? 'rgba(47,208,196,0.15)' : 'transparent',
                  filter: rating && rating !== i + 1 ? 'grayscale(1) opacity(.5)' : 'none' }}>{f}</button>
            ))}
          </div>

          <label style={lab} htmlFor="fb-liked">{tr('fb_liked')}</label>
          <textarea id="fb-liked" value={liked} onChange={e=>setLiked(e.target.value)} maxLength={1000} style={box}/>
          <label style={lab} htmlFor="fb-conf">{tr('fb_confusing')}</label>
          <textarea id="fb-conf" value={confusing} onChange={e=>setConfusing(e.target.value)} maxLength={1000} style={box}/>
          <label style={lab} htmlFor="fb-miss">{tr('fb_missing')}</label>
          <textarea id="fb-miss" value={missing} onChange={e=>setMissing(e.target.value)} maxLength={1000} style={box}/>

          {msg && <p style={{ fontFamily:Y.sans, fontSize:12, color:Y.coral, margin:'0 0 10px' }}>{msg}</p>}
          <div style={{ display:'flex', gap:8, justifyContent:'flex-end' }}>
            <button onClick={onClose} className="uk-press" style={{ ...ghostBtn }}>{tr('fb_cancel')}</button>
            <button onClick={submit} disabled={busy} className="uk-press"
              style={{ fontFamily:Y.disp, fontSize:14, fontWeight:600, padding:'10px 18px', borderRadius:10, border:'none',
                cursor: busy ? 'default' : 'pointer', background:Y.teal, color:Y.on, opacity: busy ? .6 : 1 }}>
              {busy ? '…' : tr('fb_send')}
            </button>
          </div>
        </>}
      </div>
    </div>
  )
}

// ── Uliza: anonymous Q&A ─────────────────────────────────────────────────────
// Youth feedback (Oct 2026) shaped this screen:
//  • People couldn't find their answer again → every question gets a private
//    code (only its hash is stored) and a "My questions" view.
//  • Someone thought another person's story was theirs → the public list is now
//    clearly labelled as other people's anonymous questions, and askers choose
//    whether their answer is shared or kept just for them.
//  • "It isn't responding" / "it didn't send" → the button always responds,
//    the security check runs invisibly, and every send ends in a clear message.
// A sub-view lives in the hash (#ask or #ask/mine) and the draft survives
// navigating away (sessionStorage; cleared on Quick Exit / closing the tab).
const KEEP_PRIVATE_DEFAULT = false   // flip to true to make "just for me" the default

function PeerVoices({ tr, isDesktop }) {
  const PEERS = [
    { img:'/char/kevo-cut.png',   name:'Kevo',   age:'22', q:'peer_kevo',   acc:Y.gold },
    { img:'/char/agneta-cut.png', name:'Agneta', age:'17', q:'peer_agneta', acc:Y.teal },
    { img:'/char/brenda-cut.png', name:'Brenda', age:'20', q:'peer_brenda', acc:Y.green },
  ]
  return (
    <div style={{ margin:'22px 0 4px' }}>
      <p style={{ fontFamily:Y.sans, fontSize:11, fontWeight:800, letterSpacing:'.06em', textTransform:'uppercase', color:Y.teal, margin:'0 2px 9px' }}>{tr('peer_title')}</p>
      <div style={{ display:'flex', gap:8 }}>
        {PEERS.map(pr => (
          <div key={pr.name} style={{ flex:1, minWidth:0, background:Y.card, border:`1px solid ${Y.line}`,
            borderTop: isDesktop ? `1px solid ${Y.line}` : `3px solid ${pr.acc}`, borderLeft: isDesktop ? `3px solid ${pr.acc}` : `1px solid ${Y.line}`,
            borderRadius:14, padding: isDesktop ? '12px 14px' : '8px 7px 10px',
            display:'flex', flexDirection: isDesktop ? 'row' : 'column', alignItems:'center', gap: isDesktop ? 12 : 0,
            textAlign: isDesktop ? 'left' : 'center' }}>
            <div style={{ height: isDesktop ? 96 : 66, width: isDesktop ? 80 : 'auto', flexShrink:0, display:'flex', alignItems:'flex-end', justifyContent:'center' }}>
              <img src={pr.img} alt={pr.name} loading="lazy" style={{ maxHeight: isDesktop ? 96 : 66, maxWidth: isDesktop ? '100%' : '94%', objectFit:'contain', filter:'drop-shadow(0 2px 5px rgba(0,0,0,.42))' }}/>
            </div>
            <div style={{ minWidth:0 }}>
              <div style={{ fontFamily:Y.sans, fontSize: isDesktop?13.5:11, fontWeight:800, color:Y.txt, marginTop: isDesktop?0:5 }}>{pr.name} <span style={{ color:Y.mut, fontWeight:600 }}>· {pr.age}</span></div>
              <div style={{ fontFamily:Y.sans, fontSize: isDesktop?12:9.5, color:Y.mut, lineHeight:1.45, marginTop:3 }}>{tr(pr.q)}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function Uliza({ tr, lang, isDesktop, item, setItem }) {
  const view = item === 'mine' ? 'mine' : 'ask'
  const [answered, setAnswered] = useState([])
  const [q, setQ] = useSessionState('ask_draft', '')
  const [keepPrivate, setKeepPrivate] = useSessionState('ask_private', KEEP_PRIVATE_DEFAULT)
  const [remember, setRemember] = useState(() => { try { return localStorage.getItem('ukweli_remember') !== '0' } catch { return true } })
  const [sentCode, setSentCode] = useSessionState('ask_sent_code', '')
  const [busy, setBusy] = useState(false)
  const [queued, setQueued] = useState(false)
  const [err, setErr] = useState('')
  const [tsToken, setTsToken] = useState('')
  const [savedCount, setSavedCount] = useState(() => loadSavedCodes().length)
  const [photo, setPhoto] = useState(null)        // { blob, url } — never persisted
  const [photoErr, setPhotoErr] = useState('')
  const [listening, setListening] = useState(false)
  const stopRef = useRef(null)
  const canSpeak = speechSupported()
  // Real voice notes (recorded audio, transcribed on the server)
  const canRecord = recordingSupported()
  const [voice, setVoice] = useState(null)        // { blob, url, seconds } — never persisted
  const [recording, setRecording] = useState(false)
  const [recSecs, setRecSecs] = useState(0)
  const [voiceErr, setVoiceErr] = useState('')
  const [voiceUse, setVoiceUse] = useState('answer_only')   // 'answer_only' | 'podcast'
  const [voiceAge, setVoiceAge] = useState('')              // 'adult' | 'read'
  const recStopRef = useRef(null)

  const pickPhoto = async (file) => {
    setPhotoErr('')
    if (!file) return
    try {
      const blob = await cleanPhoto(file)
      if (photo) URL.revokeObjectURL(photo.url)
      setPhoto({ blob, url: URL.createObjectURL(blob) })
    } catch { setPhotoErr(tr('photo_error')) }
  }
  const dropPhoto = () => { if (photo) URL.revokeObjectURL(photo.url); setPhoto(null) }
  const toggleMic = () => {
    if (listening) { stopRef.current?.(); setListening(false); return }
    setListening(true)
    stopRef.current = startDictation(lang, (t) => setQ(v => (v ? v.trimEnd() + ' ' : '') + t), () => setListening(false))
  }
  useEffect(() => () => stopRef.current?.(), [])

  const dropVoice = () => {
    setVoice(v => { if (v) URL.revokeObjectURL(v.url); return null })
    setVoiceUse('answer_only'); setVoiceAge('')
  }
  const toggleRecord = async () => {
    if (recording) { recStopRef.current?.(); return }
    setVoiceErr(''); if (err) setErr('')
    try {
      recStopRef.current = await startRecording({
        onTick: setRecSecs,
        onDone: (v) => {
          setRecording(false); recStopRef.current = null
          if (!v) { setVoiceErr(tr('rec_error')); return }
          setVoice(prev => { if (prev) URL.revokeObjectURL(prev.url); return v })
        },
      })
      setRecSecs(0); setRecording(true)
    } catch (e) { setVoiceErr(tr(e?.message === 'denied' ? 'rec_denied' : 'rec_error')) }
  }
  useEffect(() => () => recStopRef.current?.(), [])
  const voiceConsent = voiceUse === 'answer_only' ? 'answer_only' : (voiceAge === 'adult' ? 'podcast_voice' : 'podcast_read')

  useEffect(() => {
    // Feed respects the chosen language: Sheng shows Sheng Q&A, SWA shows SWA, EN shows EN.
    sb.from('uliza_questions').select('id,question,answer,answered_by,answered_at').eq('status','answered').eq('language', lang)
      .order('answered_at',{ascending:false}).limit(40).then(({data}) => setAnswered(data || []))
  }, [lang])
  useEffect(() => { try { localStorage.setItem('ukweli_remember', remember ? '1' : '0') } catch {} }, [remember])

  const tooShort = q.trim().length < 8 && !voice

  const doSubmit = async () => {
    setQueued(false); setBusy(true); setErr('')
    const code = newQuestionCode()
    let photo_path = null
    if (photo) {
      try { photo_path = await uploadPhoto(sb, photo.blob) }
      catch { setBusy(false); setErr(tr('photo_error')); return }
    }
    let voiceFields = {}
    if (voice) {
      try { voiceFields = { voice_path: await uploadVoice(sb, voice.blob), voice_seconds: voice.seconds, voice_consent: voiceConsent } }
      catch { setBusy(false); setErr(tr('rec_upload_error')); return }
    }
    const { error } = await tsInsert(sb, 'uliza_questions',
      { question: q.trim(), language: lang, keep_private: !!keepPrivate, ticket: code, ...(photo_path ? { photo_path } : {}), ...voiceFields }, tsToken)
    setBusy(false)
    resetTurnstile(); setTsToken('')
    if (error) { setErr(error.message && !/verification/i.test(error.message) ? error.message : tr('ask_error')); return }
    if (remember) setSavedCount(saveCode(code).length)
    track('ask', { tab: 'ask' })
    setSentCode(code); setQ(''); dropPhoto(); dropVoice()
  }
  // Pressing Ask before the (invisible) security check finishes queues the send.
  const submit = () => {
    if (busy) return
    if (recording) { setErr(tr('rec_finish_first')); return }
    if (tooShort) { setErr(tr('ask_min')); return }
    if (voice && voiceUse === 'podcast' && !voiceAge) { setErr(tr('voice_age_pick')); return }
    setErr('')
    if (!tsToken) { setQueued(true); return }
    doSubmit()
  }
  useEffect(() => { if (queued && tsToken) doSubmit() }, [queued, tsToken]) // eslint-disable-line react-hooks/exhaustive-deps

  const seg = (on) => ({ flex:1, fontFamily:Y.disp, fontSize:14, fontWeight:600, padding:'10px 0', borderRadius:12,
    border:'none', cursor:'pointer', background: on ? Y.green : 'transparent', color: on ? Y.on : Y.mut })

  return (
    <div>
      <div role="tablist" style={{ display:'flex', gap:4, padding:4, background:Y.tint,
        border:`1px solid ${Y.line}`, borderRadius:15, marginBottom:14 }}>
        <button role="tab" aria-selected={view==='ask'} onClick={()=>setItem(null)} className="uk-press" style={seg(view==='ask')}><Icon name="ask" size={16} style={{ marginRight:6 }}/>{tr('ask_tab')}</button>
        <button role="tab" aria-selected={view==='mine'} onClick={()=>setItem('mine')} className="uk-press" style={seg(view==='mine')}>
          <Icon name="key" size={16} style={{ marginRight:6 }}/>{tr('myq_title')}{savedCount > 0 ? ` (${savedCount})` : ''}
        </button>
      </div>

      {view === 'mine' ? (
        <MyQuestions tr={tr} onCount={setSavedCount} remember={remember}/>
      ) : (
      <>
      <div className="uk-card" style={{ background:Y.card, border:`1px solid ${Y.line}`, borderTop:`3px solid ${Y.green}`,
        borderRadius:18, padding:isDesktop?22:18, marginBottom:22, boxShadow:'none' }}>
        {sentCode ? (
          <div aria-live="polite">
            <p style={{ fontFamily:Y.disp, fontSize:17, color:Y.green, margin:'0 0 6px', fontWeight:600 }}>{tr('ask_sent')}</p>
            <CodeCard code={sentCode} tr={tr}/>
            <p style={{ fontFamily:Y.sans, fontSize:12.5, color:Y.mut, margin:'10px 0 0', lineHeight:1.55 }}>
              {remember ? tr('code_saved') : tr('code_not_saved')} {tr('status_pending')}
            </p>
            <NotifyButton code={sentCode} lang={lang} tr={tr}/>
            <div style={{ display:'flex', gap:8, marginTop:14, flexWrap:'wrap' }}>
              <button onClick={()=>{ setSentCode(''); setItem('mine') }} className="uk-press" style={{ background:Y.green,
                border:'none', color:Y.on, fontFamily:Y.disp, fontSize:13.5, fontWeight:600, padding:'10px 16px',
                borderRadius:12, cursor:'pointer' }}>{tr('myq_title')}</button>
              <button onClick={()=>setSentCode('')} className="uk-press" style={{ background:Y.card2,
                border:`1px solid ${Y.line}`, color:Y.green, fontFamily:Y.disp, fontSize:13.5, fontWeight:600, padding:'10px 16px',
                borderRadius:12, cursor:'pointer' }}>{tr('ask_another')}</button>
            </div>
          </div>
        ) : (
          <>
            <ol style={{ margin:'0 0 14px', padding:'0 0 0 18px', fontFamily:Y.sans, fontSize:12.5, color:Y.txt, opacity:.85, lineHeight:1.6 }}>
              <li>{tr('ask_how_1')}</li><li>{tr('ask_how_2')}</li><li>{tr('ask_how_3')}</li>
            </ol>
            <label htmlFor="uk-q" style={{ display:'block', fontFamily:Y.disp, fontSize:14, fontWeight:700, color:Y.green, margin:'2px 2px 7px' }}>{tr('ask_cta')}</label>
            <div style={{ position:'relative' }}>
              <textarea id="uk-q" value={q} onChange={e=>{ setQ(e.target.value); if (err) setErr('') }}
                placeholder={tr('ask_placeholder')} maxLength={2000}
                style={{ width:'100%', minHeight:120, resize:'vertical', background:Y.card2,
                  border:`2px solid ${Y.green}`, borderRadius:14, padding:'14px', color:Y.txt,
                  fontFamily:Y.sans, fontSize:15.5, outline:'none', lineHeight:1.5, boxShadow:'0 2px 12px rgba(63,224,160,0.12)' }}/>
              <AskNudge q={q} lang={lang} tr={tr} answered={answered} isDesktop={isDesktop}/>
            </div>
            <div style={{ display:'flex', gap:8, flexWrap:'wrap', marginTop:12 }}>
              {canRecord ? (
                <button type="button" onClick={toggleRecord} className="uk-press" aria-pressed={recording}
                  style={{ ...pillBtn, color: recording ? Y.coral : Y.txt, borderColor: recording ? Y.coral : Y.line, fontWeight: recording ? 800 : 700 }}>
                  <IconDot name="mic" color={Y.coral} live={recording}/>
                  {recording ? `${tr('rec_stop')} · ${fmtSecs(recSecs)} / ${fmtSecs(VOICE_MAX_SEC)}` : (voice ? tr('rec_again') : tr('rec_start'))}
                </button>
              ) : canSpeak && (
                <button type="button" onClick={toggleMic} className="uk-press" aria-pressed={listening}
                  style={{ ...pillBtn, color: listening ? Y.coral : Y.txt, borderColor: listening ? Y.coral : Y.line }}>
                  <IconDot name="mic" color={Y.coral} live={listening}/> {listening ? tr('voice_stop') : tr('voice_start')}
                </button>
              )}
              <label className="uk-press" style={{ ...pillBtn, cursor:'pointer' }}>
                <IconDot name="camera" color={Y.teal}/> {photo ? tr('photo_change') : tr('photo_add')}
                <input type="file" accept="image/*" style={{ display:'none' }}
                  onChange={e => { pickPhoto(e.target.files?.[0]); e.target.value = '' }}/>
              </label>
            </div>
            {listening && <p style={{ fontFamily:Y.sans, fontSize:11.5, color:Y.coral, margin:'6px 2px 0', fontWeight:600 }}>{tr('voice_listening')}</p>}
            {recording && <p aria-live="polite" style={{ fontFamily:Y.sans, fontSize:11.5, color:Y.coral, margin:'6px 2px 0', fontWeight:600 }}>● {tr('rec_recording')}</p>}
            <p style={{ fontFamily:Y.sans, fontSize:11.5, color:Y.mut, margin:'6px 2px 0', lineHeight:1.5 }}>
              {canRecord ? tr('rec_note') : canSpeak ? tr('voice_note') : tr('ask_voice_tip')}
            </p>
            {voiceErr && <p role="alert" style={{ fontFamily:Y.sans, fontSize:12, color:Y.coral, margin:'6px 2px 0' }}>{voiceErr}</p>}
            {voice && !recording && (
              <div style={{ marginTop:10, padding:12, borderRadius:12, border:`1px solid ${Y.line}`, background:Y.bg }}>
                <p style={{ fontFamily:Y.disp, fontSize:13, fontWeight:700, color:Y.green, margin:'0 0 8px' }}>
                  <Icon name="mic" size={14} style={{ marginRight:6 }}/>{tr('rec_ready')} · {fmtSecs(voice.seconds)}
                </p>
                <audio controls src={voice.url} preload="metadata" style={{ width:'100%', height:40 }}/>
                <p style={{ fontFamily:Y.sans, fontSize:12, color:Y.txt, margin:'8px 0 0', lineHeight:1.5 }}>{tr('rec_rules')}</p>
                <button type="button" onClick={dropVoice} style={{ background:'none', border:'none', padding:0, marginTop:6,
                  color:Y.coral, fontFamily:Y.sans, fontSize:12, fontWeight:700, cursor:'pointer' }}>{tr('rec_remove')}</button>
                <fieldset style={{ border:'none', margin:'12px 0 0', padding:'10px 0 0', borderTop:`1px solid ${Y.line}` }}>
                  <legend style={{ fontFamily:Y.disp, fontSize:12.5, fontWeight:700, color:Y.txt, padding:0, marginBottom:4 }}>{tr('voice_use_legend')}</legend>
                  {[['answer_only', tr('voice_use_answer')], ['podcast', tr('voice_use_podcast')]].map(([val, label]) => (
                    <label key={val} style={{ display:'flex', gap:9, alignItems:'flex-start', fontFamily:Y.sans, fontSize:12.5, color:Y.txt, padding:'5px 0', cursor:'pointer', lineHeight:1.45 }}>
                      <input type="radio" name="uk-voice-use" checked={voiceUse === val} onChange={()=>{ setVoiceUse(val); if (val === 'answer_only') setVoiceAge('') }}
                        style={{ accentColor:Y.green, width:17, height:17, margin:'1px 0 0', flexShrink:0 }}/>
                      {label}
                    </label>
                  ))}
                  {voiceUse === 'podcast' && (
                    <div style={{ margin:'4px 0 0 26px' }}>
                      {[['adult', tr('voice_age_adult')], ['read', tr('voice_age_read')]].map(([val, label]) => (
                        <label key={val} style={{ display:'flex', gap:9, alignItems:'flex-start', fontFamily:Y.sans, fontSize:12.5, color:Y.txt, padding:'5px 0', cursor:'pointer', lineHeight:1.45 }}>
                          <input type="radio" name="uk-voice-age" checked={voiceAge === val} onChange={()=>{ setVoiceAge(val); if (err) setErr('') }}
                            style={{ accentColor:Y.green, width:17, height:17, margin:'1px 0 0', flexShrink:0 }}/>
                          {label}
                        </label>
                      ))}
                    </div>
                  )}
                </fieldset>
              </div>
            )}
            {photo && (
              <div style={{ display:'flex', gap:12, alignItems:'flex-start', marginTop:10, padding:10, borderRadius:12,
                border:`1px solid ${Y.line}`, background:Y.bg }}>
                <img src={photo.url} alt="" style={{ width:72, height:72, objectFit:'cover', borderRadius:8, flexShrink:0 }}/>
                <div style={{ flex:1 }}>
                  <p style={{ fontFamily:Y.sans, fontSize:12, color:Y.txt, margin:0, lineHeight:1.5 }}>{tr('photo_rules')}</p>
                  <button type="button" onClick={dropPhoto} style={{ background:'none', border:'none', padding:0, marginTop:6,
                    color:Y.coral, fontFamily:Y.sans, fontSize:12, fontWeight:700, cursor:'pointer' }}>{tr('photo_remove')}</button>
                </div>
              </div>
            )}
            {photoErr && <p role="alert" style={{ fontFamily:Y.sans, fontSize:12, color:Y.coral, margin:'6px 2px 0' }}>{photoErr}</p>}

            <fieldset style={{ border:'none', margin:'14px 0 2px', padding:0 }}>
              <legend style={{ fontFamily:Y.disp, fontSize:12, fontWeight:600, color:Y.txt, marginBottom:6, padding:0 }}>{tr('ask_visibility')}</legend>
              {[[false, tr('ask_share_public')], [true, tr('ask_keep_private')]].map(([val, label]) => (
                <label key={String(val)} style={{ display:'flex', gap:9, alignItems:'center', fontFamily:Y.sans, fontSize:13,
                  color:Y.txt, padding:'6px 0', cursor:'pointer' }}>
                  <input type="radio" name="uk-vis" checked={!!keepPrivate === val} onChange={()=>setKeepPrivate(val)}
                    style={{ accentColor:Y.green, width:17, height:17, margin:0 }}/>
                  {label}
                </label>
              ))}
            </fieldset>
            <label style={{ display:'flex', gap:9, alignItems:'flex-start', fontFamily:Y.sans, fontSize:12, color:Y.mut,
              padding:'6px 0 0', cursor:'pointer', lineHeight:1.45 }}>
              <input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)}
                style={{ accentColor:Y.green, width:16, height:16, margin:'1px 0 0', flexShrink:0 }}/>
              {tr('remember_device')}
            </label>
            <TurnstileWidget onVerify={setTsToken} appearance="interaction-only" />
            <button onClick={submit} disabled={busy || recording} className="uk-press"
              style={{ marginTop:12, width:'100%', fontFamily:Y.disp, fontSize:16, fontWeight:700, padding:'15px 0',
                borderRadius:14, border:'none', cursor: busy ? 'wait' : 'pointer', color:Y.on,
                background:Y.green, boxShadow:'0 6px 16px rgba(63,224,160,0.28)', opacity: tooShort ? 0.6 : 1 }}>
              {busy ? (voice ? tr('ask_sending_voice') : tr('ask_sending')) : tr('ask_send')}
            </button>
            <div aria-live="polite" style={{ minHeight:18 }}>
              {queued && !err && <p style={{ fontFamily:Y.sans, fontSize:12, color:Y.gold, margin:'8px 0 0', textAlign:'center', fontWeight:600 }}>{tr('ask_wait')}</p>}
              {err && <p role="alert" style={{ fontFamily:Y.sans, fontSize:12.5, color:Y.coral, margin:'8px 0 0', textAlign:'center', fontWeight:600, lineHeight:1.5 }}>{err}</p>}
            </div>
            <p style={{ fontFamily:Y.sans, fontSize:11.5, color:Y.mut, margin:'6px 0 0', textAlign:'center', fontWeight:600 }}>
              <Icon name="lock" size={13} style={{ marginRight:5 }}/>{tr('ask_privacy')}
            </p>
          </>
        )}
      </div>

      <PeerVoices tr={tr} isDesktop={isDesktop}/>
      <AnsweredList tr={tr} answered={answered} isDesktop={isDesktop}/>
      </>
      )}
    </div>
  )
}

function CodeCard({ code, tr }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try { await navigator.clipboard.writeText(prettyCode(code)); setCopied(true); setTimeout(()=>setCopied(false), 2000) } catch {}
  }
  return (
    <div style={{ background:Y.bg, border:`1px dashed ${Y.gold}`, borderRadius:14, padding:'14px 14px 12px', marginTop:10 }}>
      <p style={{ fontFamily:Y.sans, fontSize:10.5, fontWeight:800, letterSpacing:'.1em', textTransform:'uppercase', color:Y.gold, margin:'0 0 6px' }}>{tr('code_title')}</p>
      <div style={{ display:'flex', alignItems:'center', gap:10, flexWrap:'wrap' }}>
        <span style={{ fontFamily:"ui-monospace, 'SFMono-Regular', Menlo, monospace", fontSize:22, fontWeight:700,
          letterSpacing:'.08em', color:Y.txt, userSelect:'all' }}>{prettyCode(code)}</span>
        <button onClick={copy} className="uk-press" style={{ fontFamily:Y.disp, fontSize:12.5, fontWeight:600, padding:'7px 12px',
          borderRadius:10, border:`1px solid ${Y.gold}`, background:'transparent', color:Y.gold, cursor:'pointer' }}>
          {copied ? tr('code_copied') : tr('code_copy')}
        </button>
      </div>
      <p style={{ fontFamily:Y.sans, fontSize:12.5, color:Y.txt, opacity:.85, margin:'8px 0 0', lineHeight:1.55 }}>{tr('code_body')}</p>
    </div>
  )
}

// Answered questions, kept short: the section can be hidden (remembered on this
// device), each card shows just the question until tapped, and only the first
// few are listed until "Show more", so the rest of the page is a short scroll away.
const QS_STEP = 5
// ── Instant help: emergency hotlines + quick answers from vetted content ─────
// NOT a chatbot — nothing is generated here. The emergency card is fixed,
// human-curated numbers; "quick answers" are only myth cards and questions a
// verified health worker already answered. A novel question still goes to the
// Ask lane (AI draft + human review). Instant where it's safe, reviewed where
// it matters.
const EMERGENCY_LINES = [
  ['emg_gbv', '1195', '1195'],
  ['emg_child', '116', '116'],
  ['emg_lvct', '1190', '1190'],
  ['emg_nascop', '0800 724 848', '0800724848'],
  ['emg_emergency', '999 / 112', '999'],
  ['emg_redcross', '1199', '1199'],
]
const EMERGENCY_TERMS = ['rape','raped','defile','defiled','molest','suicide','kill myself','killing myself','want to die',' to die','end my life','overdose','bleeding','haemorrhage','hemorrhage','unconscious','passed out','emergency','being beaten','beats me','beating me','assault','in danger','forced me','forced to','abused','abuse me','self harm','self-harm','hurt myself','kubakwa','nimebakwa','amenibaka','ubakaji','kunajisiwa','kujiua','najiua','nataka kufa','nitajiua','damu nyingi','kutokwa damu','dharura','nimepigwa','ananipiga','niko hatarini','hatarini','amenilazimisha','kwa nguvu','kunyanyaswa','amenidhulumu']
const isEmergency = (str) => { const t = (str || '').toLowerCase(); return EMERGENCY_TERMS.some(w => t.includes(w)) }
const STOPWORDS = new Set(['the','and','that','this','have','has','had','you','your','are','was','were','for','but','not','with','how','should','could','would','about','what','when','who','whom','why','from','they','them','their','there','here','out','get','got','can','will','just','very','really','some','any','been','being','into','than','then','him','her','his','she','its','our','ours','myself','towards','toward','which','because','around','recently','noticed','notice','issue','approach','something','someone','kwa','ya','na','ni','za','wa','katika','kama','sana','iko','vile','ama','sasa','hii','hizi','yangu','yako','ina','kuwa','pia','lakini','ili','hata'])
const QTOKENS = (str) => (str || '').toLowerCase().replace(/[^a-z0-9À-ɏ ]+/g, ' ').split(/\s+/).filter(w => w.length >= 3 && !STOPWORDS.has(w))

function EmergencyCard({ tr }) {
  return (
    <div role="alert" style={{ background:Y.card, border:`1px solid ${Y.coral}`, borderLeft:`4px solid ${Y.coral}`,
      borderRadius:16, padding:16, margin:'12px 0' }}>
      <p style={{ fontFamily:Y.disp, fontSize:16, fontWeight:700, color:Y.coral, margin:'0 0 4px' }}>{tr('emg_title')}</p>
      <p style={{ fontFamily:Y.sans, fontSize:12.5, color:Y.txt, opacity:.85, margin:'0 0 12px', lineHeight:1.55 }}>{tr('emg_sub')}</p>
      <div style={{ display:'grid', gap:8 }}>
        {EMERGENCY_LINES.map(([k, shown, tel]) => (
          <a key={k} href={`tel:${tel}`} className="uk-press" style={{ display:'flex', alignItems:'center', justifyContent:'space-between',
            gap:10, textDecoration:'none', background:Y.bg, border:`1px solid ${Y.line}`, borderRadius:12, padding:'10px 13px' }}>
            <span style={{ fontFamily:Y.sans, fontSize:13, color:Y.txt, fontWeight:600 }}>{tr(k)}</span>
            <span style={{ display:'inline-flex', alignItems:'center', gap:8, color:Y.coral }}>
              <span style={{ fontFamily:"ui-monospace, Menlo, monospace", fontSize:15, fontWeight:700 }}>{shown}</span>
              <span style={{ display:'inline-flex', alignItems:'center', gap:4, fontFamily:Y.disp, fontSize:12.5, fontWeight:700 }}><Icon name="phone" size={14} color={Y.coral}/>{tr('emg_call')}</span>
            </span>
          </a>
        ))}
      </div>
      <p style={{ fontFamily:Y.sans, fontSize:11.5, color:Y.mut, margin:'10px 0 0', lineHeight:1.5 }}>{tr('emg_note')}</p>
    </div>
  )
}

const TIER2_TERMS = ['unprotected','condom broke','condom burst','condom bust','morning after','morning-after','emergency pill','plan b',' pep','exposed to hiv','hiv exposure','might be pregnant','think i am pregnant',"think i'm pregnant",'missed my period','late period','missed period','missed pills','missed my pills','forgot my pill','forgot the pill','slept with','had sex last night','unprotected sex','came inside','pulled out','overdose','took too many','bila condom','condom ilipasuka','kidonge cha dharura','mimba','sijaona period','nimechelewa period','nililala na','ngono bila kinga','ngono jana']
const containsAny = (t, arr) => arr.some(w => t.includes(w))
// Rank by informational urgency, not only physical danger: a question can be a
// "danger now" (safety) or "time-sensitive" (the answer only helps if acted on
// in hours) — both surface as a pulsing nudge on the box the asker taps open.
function urgentTier(query) {
  const t = (query || '').toLowerCase()
  if (t.trim().length < 4) return null
  if (containsAny(t, EMERGENCY_TERMS)) return 'danger'
  if (containsAny(t, TIER2_TERMS)) return 'time'
  return null
}
const URGENT_TOPICS = { emergency:3, hiv:2, pregnancy:2, 'safer-sex':2, 'harm-reduction':2, safety:2, consent:1 }

function TimeSensitiveCard({ tr }) {
  const rows = [['time_ec_h','time_ec_b'], ['time_pep_h','time_pep_b'], ['time_std_h','time_std_b']]
  return (
    <div role="alert" style={{ background:Y.card, border:`1px solid ${Y.gold}`, borderLeft:`4px solid ${Y.gold}`, borderRadius:16, padding:16 }}>
      <p style={{ fontFamily:Y.disp, fontSize:16, fontWeight:700, color:Y.gold, margin:'0 0 4px' }}>{tr('time_title')}</p>
      <p style={{ fontFamily:Y.sans, fontSize:12.5, color:Y.txt, opacity:.85, margin:'0 0 12px', lineHeight:1.55 }}>{tr('time_sub')}</p>
      <div style={{ display:'grid', gap:8 }}>
        {rows.map(([h, b]) => (
          <div key={h} style={{ background:Y.bg, border:`1px solid ${Y.line}`, borderRadius:12, padding:'10px 13px' }}>
            <p style={{ fontFamily:Y.disp, fontSize:13, fontWeight:700, color:Y.txt, margin:0 }}>{tr(h)}</p>
            <p style={{ fontFamily:Y.sans, fontSize:12, color:Y.mut, margin:'3px 0 0', lineHeight:1.5 }}>{tr(b)}</p>
          </div>
        ))}
      </div>
      <p style={{ fontFamily:Y.sans, fontSize:12.5, color:Y.txt, fontWeight:700, margin:'12px 0 0', lineHeight:1.5 }}>{tr('time_go')}</p>
      <a href="tel:0800724848" className="uk-press" style={{ display:'inline-flex', alignItems:'center', gap:7, marginTop:10,
        textDecoration:'none', background:Y.green, color:Y.on, borderRadius:12, padding:'10px 14px', fontFamily:Y.disp, fontSize:13, fontWeight:700 }}>
        <Icon name="phone" size={15} color={Y.on}/> NASCOP Uliza · 0800 724 848
      </a>
    </div>
  )
}

// The two-step nudge: a red pulsing pill sits on the Ask box; tapping it opens
// the matching card centred at eye level, instead of burying it down the page.
// AskNudge — one floating dot in the Ask box. Red + pulsing for danger/time
// (opens the emergency / time-sensitive card); teal for a matching quick answer
// (opens the answer card). Tap reveals the card at eye level, like the emergency.
function AskNudge({ q, lang, tr, answered, isDesktop }) {
  const [open, setOpen] = useState(false)
  const [cards, setCards] = useState([])
  const [know, setKnow] = useState([])
  const [openId, setOpenId] = useState('init')
  const [suggestFor, setSuggestFor] = useState(null)
  useEffect(() => {
    sb.from('ukweli_cards').select('*').eq('active', true).then(({ data }) => setCards(data || []))
    sb.from('ukweli_knowledge').select('*').eq('active', true).then(({ data }) => setKnow(data || []))
  }, [])
  const tier = urgentTier(q)
  const query = (q || '').trim()
  const matches = useMemo(() => {
    const toks = QTOKENS(query)
    const ql = query.toLowerCase()
    if (query.length < 5) return []
    // Strict + keyword-sensitive: only the curated knowledge base, and only when
    // the query holds a multi-word keyword phrase, or at least two keyword hits.
    // The question text adds ranking weight only; it never triggers the dot.
    const pool = []
    for (const k of know) {
      if (k.language && k.language !== lang && k.language !== 'en') continue
      let phrase = 0, word = 0
      for (const kw of (k.keywords || [])) { const kk = String(kw).toLowerCase(); if (kk && ql.includes(kk)) { if (kk.includes(' ')) phrase++; else word++ } }
      if (!(phrase >= 1 || (phrase + word) >= 2)) continue
      let qtok = 0; const qlc = (k.question || '').toLowerCase(); for (const t of toks) if (qlc.includes(t)) qtok++
      const score = phrase * 2 + word * 1.5 + qtok * 0.4 + (URGENT_TOPICS[k.topic] || 0) * 0.2
      pool.push({ kind:'know', id:'k'+k.id, slug:k.slug, score, urg: URGENT_TOPICS[k.topic] || 0, title:k.question, body:k.answer, by:k.byline || 'Nurse Charity', source:k.source, url:k.source_url, resources:k.resources || [] })
    }
    return pool.sort((x, y) => (y.score - x.score) || (y.urg - x.urg)).slice(0, 3)
  }, [cards, know, answered, lang, query])
  useEffect(() => {
    if (!open) return
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])
  const has = !!tier || matches.length > 0
  useEffect(() => { if (!has) setOpen(false) }, [has])
  if (!has) return null
  const pill = tier ? { color:Y.coral, cls:'uk-pulse', label:tr('urgent_pill') }
                     : { color:Y.teal, cls:'uk-pulse-teal', label:tr('quick_pill') }
  return (
    <>
      <button type="button" onClick={()=>{ setOpen(true); if (!tier && matches[0] && matches[0].slug) track('quick_answer', { item: matches[0].slug }) }} aria-label={pill.label} className={`uk-press ${pill.cls}`}
        style={{ position:'absolute', right:10, bottom:10, display:'inline-flex', alignItems:'center', gap:7,
          background:pill.color, color:'#fff', border:'none', borderRadius:999, padding:'7px 12px',
          fontFamily:Y.disp, fontSize:12, fontWeight:700, cursor:'pointer', zIndex:3 }}>
        <span aria-hidden="true" style={{ width:8, height:8, borderRadius:'50%', background:'#fff' }}/> {pill.label}
      </button>
      {open && (
        <div role="dialog" aria-modal="true" onClick={()=>setOpen(false)}
          style={{ position:'fixed', inset:0, background:'rgba(3,15,12,.6)', zIndex:1000,
            display:'flex', justifyContent:'center', alignItems:'flex-start', padding:'10vh 16px 16px', overflowY:'auto' }}>
          <div onClick={e=>e.stopPropagation()} style={{ width:'100%', maxWidth:460 }}>
            {tier === 'danger' && <EmergencyCard tr={tr}/>}
            {tier === 'time' && <TimeSensitiveCard tr={tr}/>}
            {matches.length > 0 && (
              <div style={{ background:Y.card, border:`1px solid ${Y.teal}`, borderLeft:`4px solid ${Y.teal}`, borderRadius:16, padding:'14px', marginTop: tier ? 10 : 0 }}>
                <p style={{ fontFamily:Y.disp, fontSize:15, fontWeight:700, color:Y.teal, margin:'0 0 2px' }}>💡 {tr('quick_title')}</p>
                <p style={{ fontFamily:Y.sans, fontSize:11.5, color:Y.mut, margin:'0 0 10px', lineHeight:1.5 }}>{tr('quick_sub')}</p>
                <div style={{ display:'grid', gap:8 }}>
                  {matches.map((m, idx) => {
                    const o = openId === m.id || (openId === 'init' && idx === 0)
                    return (
                      <div key={m.id} className="uk-card" style={{ background:Y.card2, border:`1px solid ${o ? Y.green : Y.line}`, borderRadius:14 }}>
                        <button onClick={()=>{ if (!o && m.slug) track('quick_answer', { item: m.slug }); setOpenId(o ? '' : m.id) }} aria-expanded={o}
                          style={{ display:'flex', gap:10, alignItems:'flex-start', justifyContent:'space-between', width:'100%', textAlign:'left', background:'none', border:'none', cursor:'pointer', padding:'12px 13px', color:Y.txt }}>
                          <span style={{ flex:1 }}>
                            <span style={{ fontFamily:Y.sans, fontSize:10, fontWeight:800, letterSpacing:'.06em', textTransform:'uppercase', color: m.kind === 'myth' ? Y.gold : m.kind === 'know' ? Y.teal : Y.green }}>{m.kind === 'myth' ? tr('quick_myth') : m.kind === 'know' ? (m.by || 'Nurse Charity') : tr('quick_answered')}</span>
                            <span style={{ display:'block', fontFamily:Y.disp, fontSize:14.5, fontWeight:600, lineHeight:1.3, marginTop:3 }}>{m.title}</span>
                          </span>
                          <span aria-hidden="true" style={{ color:Y.green, fontSize:18, lineHeight:1, flexShrink:0, transform: o ? 'rotate(45deg)' : 'none', transition:'transform .15s' }}>+</span>
                        </button>
                        {o && (
                          <div style={{ padding:'0 13px 12px' }}>
                            <p style={{ fontFamily:Y.sans, fontSize:13.5, color:Y.txt, lineHeight:1.65, margin:0, opacity:.9, whiteSpace:'pre-line' }}>{m.body}</p>
                            {m.extra && <p style={{ fontFamily:Y.sans, fontSize:12.5, color:Y.txt, lineHeight:1.6, margin:'8px 0 0', opacity:.8 }}><b>{tr('what_to_do')}:</b> {m.extra}</p>}
                            {m.kind === 'know' ? (
                              <div style={{ marginTop:10 }}>
                                <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                                  <img src="/char/charity-cut.png" alt="Nurse Charity" loading="lazy" style={{ width:34, height:34, borderRadius:'50%', objectFit:'cover', objectPosition:'top', border:`2px solid ${Y.teal}`, background:Y.card2, flexShrink:0 }}/>
                                  <p style={{ fontFamily:Y.sans, fontSize:11, color:Y.green, margin:0, fontWeight:700 }}>✓ {m.by || 'Nurse Charity'}
                                    {m.source && <a href={m.url || '#'} target="_blank" rel="noopener noreferrer" style={{ fontFamily:Y.sans, fontSize:11, color:Y.teal, fontWeight:700, textDecoration:'none', marginLeft:6 }}>· {m.source} ↗</a>}
                                  </p>
                                </div>
                                {(m.resources || []).length > 0 && (
                                  <div style={{ display:'flex', flexWrap:'wrap', gap:6, marginTop:9 }}>
                                    {m.resources.map((r, i) => {
                                      const call = r.k === 'call', ext = r.k === 'link'
                                      return (
                                        <a key={i} href={call ? `tel:${r.v}` : r.v} {...(ext ? { target:'_blank', rel:'noopener noreferrer' } : {})} className="uk-press"
                                          style={{ display:'inline-flex', alignItems:'center', gap:5, textDecoration:'none', background: call ? Y.green : Y.tint, color: call ? Y.on : Y.txt, border:`1px solid ${call ? Y.green : Y.line}`, borderRadius:999, padding:'6px 11px', fontFamily:Y.disp, fontSize:12, fontWeight:700 }}>
                                          <Icon name={call ? 'phone' : r.k === 'app' ? 'ask' : 'search'} size={13} color={call ? Y.on : Y.green}/>{r.label}
                                        </a>
                                      )
                                    })}
                                  </div>
                                )}
                                {lang === 'sheng' && (
                                  <button type="button" onClick={()=>setSuggestFor(m)} className="uk-press"
                                    style={{ display:'inline-flex', alignItems:'center', gap:5, marginTop:9, background:'transparent', border:`1px solid ${Y.teal}`, color:Y.teal, borderRadius:999, padding:'6px 11px', fontFamily:Y.disp, fontSize:12, fontWeight:700, cursor:'pointer' }}>✍️ {tr('sheng_cta')}</button>
                                )}
                              </div>
                            ) : m.by ? (
                              <p style={{ fontFamily:Y.sans, fontSize:11, color:Y.green, margin:'8px 0 0', fontWeight:700 }}>✓ {m.by}</p>
                            ) : null}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
            <button type="button" onClick={()=>setOpen(false)} className="uk-press"
              style={{ width:'100%', marginTop:10, background:Y.card2, border:`1px solid ${Y.line}`, color:Y.txt, fontFamily:Y.disp, fontSize:14, fontWeight:600, padding:'12px 0', borderRadius:12, cursor:'pointer' }}>{tr('urgent_close')}</button>
          </div>
        </div>
      )}
      {suggestFor && <ShengSuggest tr={tr} entrySlug={suggestFor.slug} entryTitle={suggestFor.title} onClose={()=>setSuggestFor(null)}/>}
    </>
  )
}

function UrgentNudge({ q, lang, tr }) {
  const [open, setOpen] = useState(false)
  const tier = urgentTier(q)
  useEffect(() => {
    if (!open) return
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])
  useEffect(() => { if (!tier) setOpen(false) }, [tier])
  if (!tier) return null
  return (
    <>
      <button type="button" onClick={()=>setOpen(true)} aria-label={tr('urgent_pill')}
        className="uk-press uk-pulse"
        style={{ position:'absolute', right:10, bottom:10, display:'inline-flex', alignItems:'center', gap:7,
          background:Y.coral, color:'#fff', border:'none', borderRadius:999, padding:'7px 12px',
          fontFamily:Y.disp, fontSize:12, fontWeight:700, cursor:'pointer', zIndex:3 }}>
        <span aria-hidden="true" style={{ width:8, height:8, borderRadius:'50%', background:'#fff' }}/> {tr('urgent_pill')}
      </button>
      {open && (
        <div role="dialog" aria-modal="true" onClick={()=>setOpen(false)}
          style={{ position:'fixed', inset:0, background:'rgba(3,15,12,.6)', zIndex:1000,
            display:'flex', justifyContent:'center', alignItems:'flex-start', padding:'12vh 16px 16px', overflowY:'auto' }}>
          <div onClick={e=>e.stopPropagation()} style={{ width:'100%', maxWidth:440 }}>
            {tier === 'danger' ? <EmergencyCard tr={tr}/> : <TimeSensitiveCard tr={tr}/>}
            <button type="button" onClick={()=>setOpen(false)} className="uk-press"
              style={{ width:'100%', marginTop:10, background:Y.card2, border:`1px solid ${Y.line}`, color:Y.txt,
                fontFamily:Y.disp, fontSize:14, fontWeight:600, padding:'12px 0', borderRadius:12, cursor:'pointer' }}>
              {tr('urgent_close')}
            </button>
          </div>
        </div>
      )}
    </>
  )
}

function InstantAnswers({ q, lang, tr, answered, isDesktop }) {
  const [cards, setCards] = useState([])
  const [know, setKnow] = useState([])
  const [openId, setOpenId] = useState('init')
  const [suggestFor, setSuggestFor] = useState(null)
  useEffect(() => {
    sb.from('ukweli_cards').select('*').eq('active', true).then(({ data }) => setCards(data || []))
    sb.from('ukweli_knowledge').select('*').eq('active', true).then(({ data }) => setKnow(data || []))
  }, [])
  const query = (q || '').trim()
  const matches = useMemo(() => {
    const toks = QTOKENS(query)
    const ql = query.toLowerCase()
    if (query.length < 5) return []
    // Strict + keyword-sensitive: only the curated knowledge base, and only when
    // the query holds a multi-word keyword phrase, or at least two keyword hits.
    // The question text adds ranking weight only; it never triggers the dot.
    const pool = []
    for (const k of know) {
      if (k.language && k.language !== lang && k.language !== 'en') continue
      let phrase = 0, word = 0
      for (const kw of (k.keywords || [])) { const kk = String(kw).toLowerCase(); if (kk && ql.includes(kk)) { if (kk.includes(' ')) phrase++; else word++ } }
      if (!(phrase >= 1 || (phrase + word) >= 2)) continue
      let qtok = 0; const qlc = (k.question || '').toLowerCase(); for (const t of toks) if (qlc.includes(t)) qtok++
      const score = phrase * 2 + word * 1.5 + qtok * 0.4 + (URGENT_TOPICS[k.topic] || 0) * 0.2
      pool.push({ kind:'know', id:'k'+k.id, slug:k.slug, score, urg: URGENT_TOPICS[k.topic] || 0, title:k.question, body:k.answer, by:k.byline || 'Nurse Charity', source:k.source, url:k.source_url, resources:k.resources || [] })
    }
    return pool.sort((x, y) => (y.score - x.score) || (y.urg - x.urg)).slice(0, 3)
  }, [cards, know, answered, lang, query])

  if (matches.length === 0) {
    if (QTOKENS(query).length >= 2 && query.length >= 12)
      return <p style={{ fontFamily:Y.sans, fontSize:12, color:Y.mut, margin:'10px 2px 0', lineHeight:1.5, fontStyle:'italic' }}>{tr('quick_none')}</p>
    return null
  }
  return (
    <div style={{ margin:'14px 0 0' }}>
      {matches.length > 0 && (
        <div style={{ background:Y.card2, border:`1px solid ${Y.teal}`, borderLeft:`4px solid ${Y.teal}`, borderRadius:16, padding:'14px 14px 12px' }}>
        <p style={{ fontFamily:Y.disp, fontSize:14, fontWeight:700, color:Y.teal, margin:'0 0 2px' }}>💡 {tr('quick_title')}</p>
        <p style={{ fontFamily:Y.sans, fontSize:11.5, color:Y.mut, margin:'0 0 10px', lineHeight:1.5 }}>{tr('quick_sub')}</p>
        <div style={{ display:'grid', gridTemplateColumns: isDesktop ? '1fr 1fr' : '1fr', gap:8, alignItems:'start' }}>
          {matches.map((m, idx) => {
            const open = openId === m.id || (openId === 'init' && idx === 0)
            return (
              <div key={m.id} className="uk-card" style={{ background:Y.card, border:`1px solid ${open ? Y.green : Y.line}`, borderRadius:14 }}>
                <button onClick={()=>setOpenId(open ? '' : m.id)} aria-expanded={open}
                  style={{ display:'flex', gap:10, alignItems:'flex-start', justifyContent:'space-between', width:'100%', textAlign:'left',
                    background:'none', border:'none', cursor:'pointer', padding:'12px 13px', color:Y.txt }}>
                  <span style={{ flex:1 }}>
                    <span style={{ fontFamily:Y.sans, fontSize:10, fontWeight:800, letterSpacing:'.06em', textTransform:'uppercase',
                      color: m.kind === 'myth' ? Y.gold : m.kind === 'know' ? Y.teal : Y.green }}>{m.kind === 'myth' ? tr('quick_myth') : m.kind === 'know' ? (m.by || 'Nurse Charity') : tr('quick_answered')}</span>
                    <span style={{ display:'block', fontFamily:Y.disp, fontSize:14.5, fontWeight:600, lineHeight:1.3, marginTop:3 }}>{m.title}</span>
                  </span>
                  <span aria-hidden="true" style={{ color:Y.green, fontSize:18, lineHeight:1, flexShrink:0, transform: open ? 'rotate(45deg)' : 'none', transition:'transform .15s' }}>+</span>
                </button>
                {open && (
                  <div style={{ padding:'0 13px 12px' }}>
                    <p style={{ fontFamily:Y.sans, fontSize:13.5, color:Y.txt, lineHeight:1.65, margin:0, opacity:.88, whiteSpace:'pre-line' }}>{m.body}</p>
                    {m.extra && <p style={{ fontFamily:Y.sans, fontSize:12.5, color:Y.txt, lineHeight:1.6, margin:'8px 0 0', opacity:.8 }}><b>{tr('what_to_do')}:</b> {m.extra}</p>}
                    {m.kind === 'know' ? (
                      <div style={{ marginTop:10 }}>
                        <p style={{ fontFamily:Y.sans, fontSize:11, color:Y.green, margin:0, fontWeight:700 }}>✓ {m.by || 'Nurse Charity'}
                          {m.source && <a href={m.url || '#'} target="_blank" rel="noopener noreferrer" style={{ fontFamily:Y.sans, fontSize:11, color:Y.teal, fontWeight:700, textDecoration:'none', marginLeft:6 }}>· {m.source} ↗</a>}
                        </p>
                        {(m.resources || []).length > 0 && (
                          <div style={{ display:'flex', flexWrap:'wrap', gap:6, marginTop:9 }}>
                            {m.resources.map((r, i) => {
                              const call = r.k === 'call', ext = r.k === 'link'
                              return (
                                <a key={i} href={call ? `tel:${r.v}` : r.v} {...(ext ? { target:'_blank', rel:'noopener noreferrer' } : {})} className="uk-press"
                                  style={{ display:'inline-flex', alignItems:'center', gap:5, textDecoration:'none',
                                    background: call ? Y.green : Y.tint, color: call ? Y.on : Y.txt,
                                    border:`1px solid ${call ? Y.green : Y.line}`, borderRadius:999, padding:'6px 11px',
                                    fontFamily:Y.disp, fontSize:12, fontWeight:700 }}>
                                  <Icon name={call ? 'phone' : r.k === 'app' ? 'ask' : 'search'} size={13} color={call ? Y.on : Y.green}/>{r.label}
                                </a>
                              )
                            })}
                          </div>
                        )}
                        {lang === 'sheng' && (
                          <button type="button" onClick={()=>setSuggestFor(m)} className="uk-press"
                            style={{ display:'inline-flex', alignItems:'center', gap:5, marginTop:9, background:'transparent',
                              border:`1px solid ${Y.teal}`, color:Y.teal, borderRadius:999, padding:'6px 11px',
                              fontFamily:Y.disp, fontSize:12, fontWeight:700, cursor:'pointer' }}>✍️ {tr('sheng_cta')}</button>
                        )}
                      </div>
                    ) : m.by ? (
                      <p style={{ fontFamily:Y.sans, fontSize:11, color:Y.green, margin:'8px 0 0', fontWeight:700 }}>✓ {m.by}</p>
                    ) : null}
                  </div>
                )}
              </div>
            )
          })}
        </div>
        </div>
      )}
      {suggestFor && <ShengSuggest tr={tr} entrySlug={suggestFor.slug} entryTitle={suggestFor.title} onClose={()=>setSuggestFor(null)}/>}
    </div>
  )
}

function NotifyButton({ code, lang, tr }) {
  const [state, setState] = useState('idle')  // idle | working | on | msg
  const [msg, setMsg] = useState('')
  if (!pushSupported()) return null
  const go = async () => {
    setState('working')
    const r = await notifyWhenAnswered(code, lang)
    if (r === 'ok') { setState('on'); return }
    setMsg(tr(r === 'blocked' ? 'notify_blocked' : r === 'ios' ? 'notify_ios' : r === 'unsupported' ? 'notify_unsupported' : 'notify_err'))
    setState('msg')
  }
  if (state === 'on') return <p style={{ fontFamily:Y.sans, fontSize:12.5, color:Y.green, margin:'12px 0 0', fontWeight:700 }}>{tr('notify_on')}</p>
  return (
    <div style={{ marginTop:12 }}>
      <button onClick={go} disabled={state === 'working'} className="uk-press" style={{ ...ghostBtn, borderColor:Y.gold, color:Y.gold }}>
        {state === 'working' ? tr('notify_working') : tr('notify_cta')}
      </button>
      {state === 'msg' && <p style={{ fontFamily:Y.sans, fontSize:12, color:Y.mut, margin:'8px 0 0', lineHeight:1.5 }}>{msg}</p>}
    </div>
  )
}

const shLbl = { display:'block', fontFamily:Y.disp, fontSize:11.5, fontWeight:600, color:Y.mut, margin:'8px 0 3px' }
const shInput = { width:'100%', background:Y.bg, border:`1px solid ${Y.line}`, borderRadius:12, padding:'10px 12px', color:Y.txt, fontFamily:Y.sans, fontSize:14, outline:'none', resize:'vertical', marginBottom:2 }
function shengVisitor() {
  try { let v = localStorage.getItem('uk_visitor'); if (!v) { v = Math.random().toString(36).slice(2, 12); localStorage.setItem('uk_visitor', v) } return v } catch { return '' }
}
// "My Sheng" — a Sheng-only bar inviting young users to improve the wording.
function ShengBar({ tr }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <div style={{ display:'flex', alignItems:'center', gap:10, flexWrap:'wrap', background:Y.card,
        border:`1px solid ${Y.line}`, borderLeft:`3px solid ${Y.teal}`, borderRadius:14, padding:'11px 13px', margin:'0 0 16px' }}>
        <span style={{ fontFamily:Y.sans, fontSize:12.5, color:Y.txt, lineHeight:1.5, flex:1, minWidth:170 }}>{tr('sheng_bar')}</span>
        <button onClick={()=>setOpen(true)} className="uk-press" style={{ fontFamily:Y.disp, fontSize:12.5, fontWeight:700,
          padding:'8px 13px', borderRadius:12, border:`1px solid ${Y.teal}`, background:'transparent', color:Y.teal, cursor:'pointer', flexShrink:0 }}>{tr('sheng_cta')}</button>
      </div>
      {open && <ShengSuggest tr={tr} onClose={()=>setOpen(false)}/>}
    </>
  )
}
function ShengSuggest({ tr, onClose, entrySlug = null, entryTitle = '' }) {
  const [orig, setOrig] = useState('')
  const [sug, setSug] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [err, setErr] = useState('')
  const send = async () => {
    if (sug.trim().length < 2) { setErr(tr('sheng_min')); return }
    setBusy(true); setErr('')
    const { data, error } = await sb.rpc('ukweli_sheng_suggest', { p: { suggestion:sug, original_text:orig, note, lang:'sheng', entry_slug:entrySlug, visitor:shengVisitor() } })
    setBusy(false)
    if (error || data !== 'ok') { setErr(tr('sheng_err')); return }
    setDone(true)
  }
  return (
    <div role="dialog" aria-modal="true" onClick={onClose} style={{ position:'fixed', inset:0, background:'rgba(3,15,12,.6)', zIndex:1000,
      display:'flex', justifyContent:'center', alignItems:'flex-start', padding:'10vh 16px 16px', overflowY:'auto' }}>
      <div onClick={e=>e.stopPropagation()} style={{ width:'100%', maxWidth:440, background:Y.card, border:`1px solid ${Y.line}`, borderRadius:18, padding:18 }}>
        {done ? (
          <>
            <p style={{ fontFamily:Y.disp, fontSize:16, fontWeight:700, color:Y.green, margin:'0 0 12px' }}>{tr('sheng_sent')}</p>
            <button onClick={onClose} className="uk-press" style={{ width:'100%', background:Y.green, border:'none', color:Y.on, fontFamily:Y.disp, fontSize:14, fontWeight:600, padding:'12px 0', borderRadius:12, cursor:'pointer' }}>{tr('sheng_close')}</button>
          </>
        ) : (
          <>
            <p style={{ fontFamily:Y.disp, fontSize:16, fontWeight:700, color:Y.txt, margin:'0 0 4px' }}>{tr('sheng_title')}</p>
            {entryTitle && <p style={{ fontFamily:Y.sans, fontSize:12, color:Y.teal, margin:'0 0 8px', fontWeight:600, lineHeight:1.4 }}>{tr('sheng_about')}: “{entryTitle}”</p>}
            <label style={shLbl}>{tr('sheng_orig')}</label>
            <textarea value={orig} onChange={e=>setOrig(e.target.value)} rows={2} style={shInput}/>
            <label style={shLbl}>{tr('sheng_sug')} *</label>
            <textarea value={sug} onChange={e=>{ setSug(e.target.value); if (err) setErr('') }} rows={2} style={shInput}/>
            <label style={shLbl}>{tr('sheng_note')}</label>
            <input value={note} onChange={e=>setNote(e.target.value)} style={{ ...shInput, resize:'none' }}/>
            {err && <p role="alert" style={{ fontFamily:Y.sans, fontSize:12, color:Y.coral, margin:'8px 0 0', fontWeight:600 }}>{err}</p>}
            <div style={{ display:'flex', gap:8, marginTop:14 }}>
              <button onClick={send} disabled={busy} className="uk-press" style={{ flex:1, background:Y.teal, border:'none', color:Y.on, fontFamily:Y.disp, fontSize:14, fontWeight:600, padding:'12px 0', borderRadius:12, cursor:'pointer' }}>{busy ? '…' : tr('sheng_send')}</button>
              <button onClick={onClose} className="uk-press" style={{ background:Y.card2, border:`1px solid ${Y.line}`, color:Y.txt, fontFamily:Y.disp, fontSize:14, fontWeight:600, padding:'12px 16px', borderRadius:12, cursor:'pointer' }}>{tr('sheng_close')}</button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function AnsweredList({ tr, answered, isDesktop }) {
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem('ukweli_qs_hidden') === '1' } catch { return false } })
  const [shown, setShown] = useState(QS_STEP)
  const [openId, setOpenId] = useState(null)
  const toggleHidden = () => setHidden(h => {
    try { localStorage.setItem('ukweli_qs_hidden', h ? '0' : '1') } catch {}
    return !h
  })
  const rest = Math.max(0, answered.length - shown)
  return (
    <>
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:10 }}>
        <SectionLabel color={Y.green}>{tr('public_label')}{answered.length ? ` (${answered.length})` : ''}</SectionLabel>
        {answered.length > 0 && (
          <button onClick={toggleHidden} aria-expanded={!hidden} className="uk-press"
            style={{ ...ghostBtn, padding:'5px 11px', fontSize:12, marginBottom:10, flexShrink:0 }}>
            {hidden ? tr('qs_show') : tr('qs_hide')} <span aria-hidden="true">{hidden ? '▾' : '▴'}</span>
          </button>
        )}
      </div>
      {!hidden && <>
        <p style={{ fontFamily:Y.sans, fontSize:12, color:Y.mut, margin:'-6px 0 13px', lineHeight:1.5 }}>{tr('public_sub')}</p>
        {answered.length === 0 && (
          <p style={{ fontFamily:Y.sans, fontSize:13.5, color:Y.mut, fontStyle:'italic' }}>{tr('no_answers')}</p>
        )}
        <div style={{ display:'grid', gridTemplateColumns: isDesktop?'1fr 1fr':'1fr', gap:9, alignItems:'start' }}>
          {answered.slice(0, shown).map(a => {
            const open = openId === a.id
            return (
              <div key={a.id} className="uk-card" style={{ background:Y.card, border:`1px solid ${open ? Y.green : Y.line}`, borderRadius:14 }}>
                <button onClick={()=>setOpenId(open ? null : a.id)} aria-expanded={open}
                  style={{ display:'flex', gap:10, alignItems:'flex-start', justifyContent:'space-between', width:'100%', textAlign:'left',
                    background:'none', border:'none', cursor:'pointer', padding:'13px 14px', color:Y.txt }}>
                  <span style={{ fontFamily:Y.disp, fontSize:15.5, fontWeight:600, lineHeight:1.3 }}>{a.question}</span>
                  <span aria-hidden="true" style={{ color:Y.green, fontSize:18, lineHeight:1, flexShrink:0, transform: open ? 'rotate(45deg)' : 'none', transition:'transform .15s' }}>+</span>
                </button>
                {open ? (
                  <div style={{ padding:'0 14px 13px' }}>
                    <p style={{ fontFamily:Y.sans, fontSize:13.5, color:Y.txt, lineHeight:1.7, margin:'0 0 9px', opacity:.85, whiteSpace:'pre-line' }}>{a.answer}</p>
                    <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                      <img src="/char/charity-cut.png" alt="Nurse Charity" loading="lazy" style={{ width:30, height:30, borderRadius:'50%', objectFit:'cover', objectPosition:'top', border:`2px solid ${Y.teal}`, background:Y.card2, flexShrink:0 }}/>
                      <p style={{ fontFamily:Y.sans, fontSize:11, color:Y.green, margin:0, fontWeight:700 }}>✓ Nurse Charity · {timeAgo(a.answered_at)}</p>
                    </div>
                  </div>
                ) : (
                  <p style={{ fontFamily:Y.sans, fontSize:11.5, color:Y.green, margin:'-6px 14px 12px', fontWeight:700 }}>{tr('qs_answer')} ▾</p>
                )}
              </div>
            )
          })}
        </div>
        {rest > 0 && (
          <button onClick={()=>setShown(n => n + QS_STEP * 2)} className="uk-press"
            style={{ ...ghostBtn, marginTop:12, width:'100%', justifyContent:'center' }}>
            {tr('qs_more').replace('{n}', Math.min(rest, QS_STEP * 2))} ▾
          </button>
        )}
      </>}
    </>
  )
}

// "My questions": codes saved on this phone + any code typed in. Answers come
// from uliza_lookup(), which only ever returns rows matching a code you hold.
function MyQuestions({ tr, onCount, remember }) {
  const [codes, setCodes] = useState(() => loadSavedCodes().map(x => x.code))
  const [rows, setRows] = useState(null)
  const [entry, setEntry] = useSessionState('myq_entry', '')
  const [extra, setExtra] = useSessionState('myq_extra', [])   // typed codes not saved to the phone
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const all = [...new Set([...codes, ...extra])]

  const lookup = async (list) => {
    if (!list.length) { setRows([]); return [] }
    setBusy(true)
    const { data, error } = await sb.rpc('uliza_lookup', { codes: list })
    setBusy(false)
    if (error) { setMsg(tr('ask_error')); return null }
    setRows(data || [])
    return data || []
  }
  useEffect(() => { lookup(all) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const check = async () => {
    const c = normCode(entry)
    if (c.length < 10) { setMsg(tr('myq_notfound')); return }
    setMsg('')
    const found = await lookup([...new Set([...all, c])])
    if (found && !found.some(r => r.code === c)) { setMsg(tr('myq_notfound')); return }
    if (remember) { const l = saveCode(c); setCodes(l.map(x => x.code)); onCount(l.length) }
    else setExtra(e => [...new Set([...e, c])])
    setEntry('')
  }
  const forget = () => { forgetSavedCodes(); setCodes([]); setExtra([]); setRows([]); onCount(0) }

  const byCode = Object.fromEntries((rows || []).map(r => [r.code, r]))
  const statusColor = { answered:Y.green, pending:Y.gold, closed:Y.coral }

  return (
    <div>
      <div className="uk-card" style={{ background:Y.card, border:`1px solid ${Y.line}`, borderTop:`3px solid ${Y.gold}`,
        borderRadius:18, padding:16, marginBottom:18 }}>
        <p style={{ fontFamily:Y.sans, fontSize:13, color:Y.txt, margin:'0 0 10px', lineHeight:1.55 }}>{tr('myq_enter')}</p>
        <div style={{ display:'flex', gap:8 }}>
          <input value={entry} onChange={e=>{ setEntry(e.target.value); setMsg('') }} onKeyDown={e=>{ if (e.key==='Enter') check() }}
            placeholder="XXXX-XXXX-XXXX" autoCapitalize="characters" autoComplete="off" spellCheck={false} aria-label={tr('code_title')}
            style={{ flex:1, minWidth:0, background:Y.bg, border:`1px solid ${Y.line}`, borderRadius:12, padding:'11px 12px',
              color:Y.txt, fontFamily:"ui-monospace, Menlo, monospace", fontSize:15, letterSpacing:'.06em', outline:'none' }}/>
          <button onClick={check} disabled={busy} className="uk-press" style={{ fontFamily:Y.disp, fontSize:14, fontWeight:600,
            padding:'0 16px', borderRadius:12, border:'none', background:Y.gold, color:Y.on, cursor:'pointer' }}>{tr('myq_check')}</button>
        </div>
        {msg && <p role="alert" style={{ fontFamily:Y.sans, fontSize:12.5, color:Y.coral, margin:'8px 0 0', fontWeight:600 }}>{msg}</p>}
      </div>

      {all.length === 0 && <p style={{ fontFamily:Y.sans, fontSize:13.5, color:Y.mut, fontStyle:'italic' }}>{tr('myq_empty')}</p>}
      {all.length > 0 && rows === null && <p style={{ fontFamily:Y.sans, fontSize:13.5, color:Y.mut, fontStyle:'italic' }}>{tr('loading')}</p>}
      <div style={{ display:'grid', gap:11 }}>
        {rows !== null && all.map(c => {
          const r = byCode[c]
          if (!r) return null
          const col = statusColor[r.status] || Y.mut
          return (
            <div key={c} className="uk-card" style={{ background:Y.card, border:`1px solid ${Y.line}`, borderLeft:`4px solid ${col}`,
              borderRadius:16, padding:16 }}>
              <div style={{ display:'flex', justifyContent:'space-between', gap:8, flexWrap:'wrap', marginBottom:8 }}>
                <span style={{ fontFamily:"ui-monospace, Menlo, monospace", fontSize:11.5, color:Y.mut, letterSpacing:'.05em' }}>{prettyCode(c)}</span>
                <span style={{ fontFamily:Y.sans, fontSize:10.5, color:Y.mut }}>{timeAgo(r.created_at)}</span>
              </div>
              <p style={{ fontFamily:Y.disp, fontSize:16, fontWeight:600, color:Y.txt, margin:'0 0 8px', lineHeight:1.3 }}>{r.question}</p>
              {r.status === 'answered' ? (
                <>
                  <p style={{ fontFamily:Y.sans, fontSize:13.5, color:Y.txt, lineHeight:1.7, margin:'0 0 9px', opacity:.88, whiteSpace:'pre-line' }}>{r.answer}</p>
                  <p style={{ fontFamily:Y.sans, fontSize:11, color:Y.green, margin:0, fontWeight:700 }}>
                    ✓ Nurse Charity · {timeAgo(r.answered_at)}{r.keep_private ? ` · ${tr('myq_private_tag')}` : ''}
                  </p>
                </>
              ) : (
                <p style={{ fontFamily:Y.sans, fontSize:12.5, color:col, margin:0, fontWeight:600, lineHeight:1.5 }}>
                  {r.status === 'closed' ? tr('status_closed') : `⏳ ${tr('status_pending')}`}
                </p>
              )}
            </div>
          )
        })}
      </div>

      {all.length > 0 && (
        <div style={{ display:'flex', gap:10, justifyContent:'center', flexWrap:'wrap', marginTop:16 }}>
          <button onClick={()=>lookup(all)} disabled={busy} className="uk-press" style={{ fontFamily:Y.disp, fontSize:13, fontWeight:600,
            padding:'9px 14px', borderRadius:12, border:`1px solid ${Y.line}`, background:'transparent', color:Y.green, cursor:'pointer' }}>
            ↻ {busy ? tr('loading') : tr('myq_refresh')}</button>
          <button onClick={forget} className="uk-press" style={{ fontFamily:Y.disp, fontSize:13, fontWeight:600,
            padding:'9px 14px', borderRadius:12, border:`1px solid ${Y.line}`, background:'transparent', color:Y.mut, cursor:'pointer' }}>
            {tr('myq_forget')}</button>
        </div>
      )}
    </div>
  )
}

// ── Myth-buster cards ────────────────────────────────────────────────────────
function Myths({ tr, lang, isDesktop, item, setItem }) {
  const [cards, setCards] = useState(null)
  const open = item, setOpen = setItem          // open card lives in the URL (#myths/<id>)
  const [community, setCommunity] = useState([])
  const [shareOpen, setShareOpen] = useSessionState('myth_share_open', false)
  const [caption, setCaption] = useSessionState('myth_caption', '')
  const [subMedia, setSubMedia] = useState(null)   // { url, type }
  const [subUploading, setSubUploading] = useState(false)
  const [subToken, setSubToken] = useState('')
  const [subBusy, setSubBusy] = useState(false)
  const [sent, setSent] = useState(false)

  useEffect(() => {
    sb.from('ukweli_submissions').select('*').eq('status', 'approved').order('created_at', { ascending:false }).limit(30).then(({ data }) => setCommunity(data || []))
  }, [])

  const upSub = async (file) => {
    if (!file) return
    setSubUploading(true)
    const ext = (file.name.split('.').pop() || 'bin').toLowerCase()
    const path = `submissions/${Date.now()}-${Math.random().toString(36).slice(2,8)}.${ext}`
    const { error } = await sb.storage.from('ukweli-media').upload(path, file, { contentType:file.type, upsert:false })
    setSubUploading(false)
    if (error) { setSubMedia(null); return }
    const url = sb.storage.from('ukweli-media').getPublicUrl(path).data.publicUrl
    setSubMedia({ url, type: file.type.startsWith('image') ? 'image' : file.type.startsWith('video') ? 'video' : 'file' })
  }

  const submitShare = async () => {
    if (caption.trim().length < 4 || !subToken) return
    setSubBusy(true)
    const { error } = await tsInsert(sb, 'ukweli_submissions', { caption:caption.trim(), media_url:subMedia?.url || null, media_type:subMedia?.type || null, language:lang }, subToken)
    setSubBusy(false)
    if (error) { resetTurnstile(); setSubToken(''); return }
    track('share', { tab: 'myths' })
    setSent(true); setCaption(''); setSubMedia(null); setShareOpen(false)
  }

  useEffect(() => {
    sb.from('ukweli_cards').select('*').eq('active', true).order('sort_order')
      .then(({data}) => setCards(data || []))
  }, [])
  const byLang = (cards || []).filter(c => c.language === lang)
  const list = byLang.length ? byLang : (cards || []).filter(c => c.language === 'en')
  const fellBack = cards !== null && lang !== 'en' && !byLang.length && list.length > 0
  useScrollToItem(open, cards !== null)

  return (
    <div>
      <p style={{ fontFamily:Y.sans, fontSize:13.5, color:Y.txt, opacity:.7, margin:'0 0 18px', lineHeight:1.6, fontWeight:500 }}>
        {tr('myths_intro')}
      </p>
      {/* Share a myth you've heard — moderated */}
      <div className="uk-card" style={{ background:Y.card, border:`1px solid ${Y.line}`, borderLeft:`4px solid ${Y.coral}`, borderRadius:16, padding:14, marginBottom:16 }}>
        {sent ? (
          <p style={{ fontFamily:Y.sans, fontSize:13.5, color:Y.txt, margin:0, fontWeight:500 }}>{tr('share_sent')}</p>
        ) : !shareOpen ? (
          <button onClick={()=>setShareOpen(true)} className="uk-press" style={{ width:'100%', textAlign:'left', background:'transparent', border:'none', cursor:'pointer', fontFamily:Y.disp, fontSize:15, fontWeight:600, color:Y.txt }}>
            {tr('share_title')}
          </button>
        ) : (
          <>
            <textarea value={caption} onChange={e=>setCaption(e.target.value)} placeholder={tr('share_ph')}
              style={{ width:'100%', minHeight:70, resize:'vertical', background:Y.bg, border:`1px solid ${Y.line}`, borderRadius:12, padding:'11px', color:Y.txt, fontFamily:Y.sans, fontSize:14, outline:'none', lineHeight:1.5 }}/>
            <div style={{ display:'flex', gap:10, alignItems:'center', flexWrap:'wrap', marginTop:8 }}>
              <label className="uk-press" style={{ fontFamily:Y.sans, fontSize:12, fontWeight:700, color:Y.teal, cursor:'pointer', border:`1px dashed ${Y.line}`, borderRadius:10, padding:'7px 11px' }}>
                {subUploading ? '…' : (subMedia ? '● ' + subMedia.type : tr('share_media'))}
                <input type="file" accept="image/*,video/*,.pdf" style={{ display:'none' }} onChange={e=>upSub(e.target.files?.[0])}/>
              </label>
            </div>
            <input value={subMedia?.url || ''} onChange={e=>{ const u=e.target.value; setSubMedia(u ? { url:u, type:inferMedia(u) } : null) }}
              placeholder={tr('paste_link')}
              style={{ width:'100%', marginTop:8, background:Y.bg, border:`1px solid ${Y.line}`, borderRadius:10, padding:'9px 11px', color:Y.txt, fontFamily:Y.sans, fontSize:12.5, outline:'none' }}/>
            <TurnstileWidget onVerify={setSubToken}/>
            <div style={{ display:'flex', gap:8 }}>
              <button onClick={submitShare} disabled={subBusy || caption.trim().length<4 || !subToken} className="uk-press"
                style={{ flex:1, fontFamily:Y.disp, fontSize:14, fontWeight:600, padding:'11px 0', borderRadius:12, border:'none', color:Y.on, cursor:'pointer',
                  background:Y.coral, opacity:(caption.trim().length<4||!subToken)?0.5:1 }}>
                {subBusy ? tr('ask_sending') : tr('share_cta')}
              </button>
              <button onClick={()=>setShareOpen(false)} className="uk-press" style={{ fontFamily:Y.disp, fontSize:14, fontWeight:600, padding:'11px 16px', borderRadius:12, border:`1px solid ${Y.line}`, background:'transparent', color:Y.mut, cursor:'pointer' }}>{tr('close_card')}</button>
            </div>
            <p style={{ fontFamily:Y.sans, fontSize:11, color:Y.mut, margin:'8px 0 0', textAlign:'center' }}><Icon name="lock" size={12} style={{ marginRight:5 }}/>{tr('ask_privacy')}</p>
          </>
        )}
      </div>

      {cards === null && <p style={{ fontFamily:Y.sans, fontSize:13.5, color:Y.mut, fontStyle:'italic' }}>{tr('loading')}</p>}
      {fellBack && <LangNote tr={tr}/>}
      {cards !== null && list.length === 0 && (
        <p style={{ fontFamily:Y.sans, fontSize:13.5, color:Y.mut, fontStyle:'italic' }}>{tr('no_answers')}</p>
      )}
      <div style={{ display:'grid', gridTemplateColumns: isDesktop?'1fr 1fr':'1fr', gap:12 }}>
        {list.map((c, i) => {
          const acc = MYTH_COLORS[i % MYTH_COLORS.length]
          const isOpen = open === String(c.id)
          return (
            <div key={c.id} id={'uk-item-' + c.id} onClick={()=>setOpen(isOpen?null:String(c.id))} className="uk-card uk-press"
              style={{ background:Y.card, border:`1px solid ${Y.line}`, borderLeft:`4px solid ${acc}`,
                borderRadius:16, padding:16, cursor:'pointer', alignSelf:'start',
                boxShadow:'none' }}>
              <div style={{ display:'flex', gap:10, alignItems:'flex-start' }}>
                <p style={{ fontFamily:Y.disp, fontSize:17.5, fontWeight:600, color:Y.txt, margin:0, lineHeight:1.3 }}>
                  “{c.claim}”
                </p>
              </div>
              {isOpen && (
                <div style={{ marginTop:13, paddingTop:13, borderTop:`1px solid ${Y.line}` }}>
                  {c.media_url && <MythMedia url={c.media_url} type={c.media_type} label={tr('open_attachment')}/>}
                  <Block label={tr('why_feels_true')} text={c.why_it_feels_true} color={Y.gold}/>
                  <Block label={tr('the_truth')} text={c.truth} color={Y.green}/>
                  <Block label={tr('what_to_do')} text={c.what_to_do} color={Y.teal}/>
                </div>
              )}
              <p style={{ fontFamily:Y.disp, fontSize:13, color:acc, margin:'12px 0 0', fontWeight:600 }}>
                {isOpen ? tr('close_card') : `${tr('bust_myth')} →`}
              </p>
            </div>
          )
        })}
      </div>
      {community.length > 0 && (
        <div style={{ marginTop:24 }}>
          <p style={{ fontFamily:Y.disp, fontSize:12, fontWeight:600, letterSpacing:'.08em', textTransform:'uppercase', color:Y.coral, margin:'0 0 12px' }}>{tr('community_title')}</p>
          <div style={{ display:'grid', gridTemplateColumns: isDesktop?'1fr 1fr':'1fr', gap:12 }}>
            {community.map(s => (
              <div key={s.id} className="uk-card" style={{ background:Y.card, border:`1px solid ${Y.line}`, borderLeft:`4px solid ${Y.coral}`, borderRadius:16, padding:16, alignSelf:'start', boxShadow:'none' }}>
                {s.media_url && <MythMedia url={s.media_url} type={s.media_type} label={tr('open_attachment')}/>}
                <p style={{ fontFamily:Y.disp, fontSize:15.5, fontWeight:600, color:Y.txt, margin:0, lineHeight:1.35 }}>“{s.caption}”</p>
                <p style={{ fontFamily:Y.sans, fontSize:10.5, color:Y.mut, margin:'8px 0 0' }}>{timeAgo(s.created_at)}</p>
              </div>
            ))}
          </div>
        </div>
      )}

    </div>
  )
}

// ── Trending: live SRHR disinfo the Radar catches on TikTok & socials ─────────
const DTY = {
  contraceptive_myth: { key:'ty_contra', color:Y.coral },
  fertility_abortion: { key:'ty_fert',   color:Y.gold },
  anti_cse:           { key:'ty_cse',    color:Y.teal },
  faith_healing:      { key:'ty_faith',  color:Y.rose },
}
const DPLAT = {
  tiktok:{ label:'TikTok', icon:'♪' }, youtube:{ label:'YouTube', icon:'▶' },
  reddit:{ label:'Reddit', icon:'↗' }, x:{ label:'X', icon:'𝕏' },
  facebook:{ label:'Facebook', icon:'f' }, instagram:{ label:'Instagram', icon:'◎' },
}
const DSOCIAL = Object.keys(DPLAT)

// Direct post embeds — TikTok / YouTube / X. Click-to-load so we never silently
// connect a young reader's device to these platforms just for opening the tab
// (the app promises "no trace"); the real inline player loads only on tap.
const EMBEDDABLE = new Set(['tiktok','youtube','x'])
const ytId = (u) => { const m = (u||'').match(/(?:v=|youtu\.be\/|\/embed\/|\/shorts\/)([A-Za-z0-9_-]{6,})/); return m ? m[1] : '' }
const tkId = (u) => { const m = (u||'').match(/\/video\/(\d+)/); return m ? m[1] : '' }
const canEmbedItem = (it) => !!it.url && (
  (it.platform==='tiktok'  && /tiktok\.com/.test(it.url)) ||
  (it.platform==='youtube' && !!ytId(it.url)) ||
  (it.platform==='x'       && /(twitter|x)\.com/.test(it.url)))
function reloadScript(id, src) {
  const old = document.getElementById(id); if (old) old.remove()
  const s = document.createElement('script'); s.id = id; s.src = src; s.async = true; document.body.appendChild(s)
}

function SocialEmbed({ url, platform, tr, accent, typoColor }) {
  const [show, setShow] = useState(false)
  const box = useRef(null)
  useEffect(() => {
    if (!show || !box.current) return
    if (platform === 'tiktok') {
      box.current.innerHTML = `<blockquote class="tiktok-embed" cite="${url}" data-video-id="${tkId(url)}" style="max-width:605px;min-width:280px;margin:0"><section></section></blockquote>`
      reloadScript('tiktok-embed-js', 'https://www.tiktok.com/embed.js')
    } else if (platform === 'youtube') {
      const id = ytId(url)
      box.current.innerHTML = id
        ? `<div style="position:relative;padding-bottom:56.25%;height:0;overflow:hidden;border-radius:12px"><iframe src="https://www.youtube-nocookie.com/embed/${id}" style="position:absolute;top:0;left:0;width:100%;height:100%;border:0" loading="lazy" allow="encrypted-media;picture-in-picture" allowfullscreen title="Embedded video"></iframe></div>`
        : ''
    } else if (platform === 'x') {
      box.current.innerHTML = `<blockquote class="twitter-tweet" data-dnt="true" data-theme="dark"><a href="${url}"></a></blockquote>`
      reloadScript('twitter-wjs', 'https://platform.twitter.com/widgets.js')
    }
  }, [show, url, platform])

  if (!show) {
    const yt = platform === 'youtube' ? ytId(url) : ''
    const thumb = yt ? `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` : ''
    const pic = DPLAT[platform] || { icon:'▶' }
    const acc = typoColor || accent || Y.coral
    return (
      <div>
        <button onClick={()=>setShow(true)} className="uk-press" aria-label={tr('load_post')}
          style={{ position:'relative', display:'block', width:'100%', padding:0, border:'none', cursor:'pointer',
            borderRadius:12, overflow:'hidden', lineHeight:0, background:acc }}>
          {thumb
            ? <img src={thumb} alt="" loading="lazy" style={{ width:'100%', aspectRatio:'16 / 9', objectFit:'cover', display:'block' }}/>
            : <div style={{ width:'100%', aspectRatio:'16 / 9', display:'flex', alignItems:'center', justifyContent:'center',
                background:`linear-gradient(135deg, ${acc}, ${Y.bg})`, fontSize:46 }}>{pic.icon}</div>}
          <span style={{ position:'absolute', inset:0, display:'flex', alignItems:'center', justifyContent:'center' }} aria-hidden>
            <span style={{ width:54, height:54, borderRadius:'50%', background:'rgba(6,36,28,0.72)', color:'#fff',
              display:'flex', alignItems:'center', justifyContent:'center', fontSize:22 }}>▶</span>
          </span>
        </button>
        <p style={{ fontFamily:Y.sans, fontSize:10, color:Y.mut, textAlign:'center', margin:'6px 0 0' }}>{tr('load_hint')}</p>
      </div>
    )
  }
  return <div ref={box} style={{ background:'#fff', borderRadius:12, overflow:'hidden', minHeight:60 }} />
}

function Disinfo({ tr, lang, isDesktop, item, setItem }) {
  const [items, setItems] = useState(null)
  const [ty, setTy] = useState('all')
  const [responses, setResponses] = useState([])
  const [openResp, setOpenResp] = useState(null)

  useEffect(() => {
    sb.from('radar_items').select('*')
      .order('scanned_at', { ascending:false }).limit(120)
      .then(({ data }) => {
        // Reviewed-out items (youth_visible=false) never show; the same story from
        // two outlets shows once; a snippet that just repeats the headline is dropped.
        const seen = new Set()
        const norm = (t) => t.replace(/\s+[-|–]\s+[^-|–]+$/, '').toLowerCase().replace(/[^a-z0-9]/g, '')
        setItems((data || [])
          .filter(i => i.youth_visible !== false && (i.is_disinfo || i.harm_score >= 5))
          .map(i => {
            const title = cleanText(i.title), snippet = cleanText(i.snippet)
            const dupSnippet = snippet && norm(title).length > 10 && snippet.toLowerCase().replace(/[^a-z0-9]/g, '').startsWith(norm(title))
            return { ...i, title, snippet: dupSnippet ? '' : snippet, source_name: cleanText(i.source_name) }
          })
          .filter(i => { if (!i.title) return false; const k = norm(i.title); if (seen.has(k)) return false; seen.add(k); return true }))
      })
      .catch(() => setItems([]))
    sb.from('disinfo_responses').select('*').eq('active', true).then(({ data }) => setResponses(data || [])).catch(() => {})
  }, [])

  // Curated, vetted counter-response for a typology (current language, EN fallback).
  const responseFor = (typology) => {
    const byT = responses.filter(r => r.typology === typology)
    return byT.find(r => r.language === lang) || byT.find(r => r.language === 'en') || null
  }
  const flaggedCount = (items || []).filter(i => i.is_disinfo).length

  const list = (items || []).filter(i => ty === 'all' || i.typology === ty)
  const chip = (on, color) => ({
    fontFamily:Y.disp, fontSize:12.5, fontWeight:600, padding:'7px 13px', borderRadius:20,
    cursor:'pointer', whiteSpace:'nowrap', border:'none',
    background: on ? color : Y.tint, color: on ? Y.on : Y.mut,
    boxShadow:'none',
  })

  return (
    <div>
      <CatchTheLatest tr={tr} lang={lang} isDesktop={isDesktop} item={item} setItem={setItem}/>

      <SectionLabel color={Y.rose}>{tr('trending_label')}</SectionLabel>
      <p style={{ fontFamily:Y.sans, fontSize:13.5, color:Y.txt, opacity:.7, margin:'-4px 0 16px', lineHeight:1.6, fontWeight:500 }}>
        {tr('disinfo_intro')}
      </p>
      {/* trending disinfo counter */}
      {flaggedCount > 0 && (
        <div className="uk-card" style={{ display:'flex', alignItems:'center', gap:14, background:Y.card, border:`1px solid ${Y.line}`, borderLeft:`4px solid ${Y.rose}`, borderRadius:16, padding:'14px 16px', marginBottom:16 }}>
          <div style={{ fontFamily:Y.disp, fontSize:40, fontWeight:700, color:Y.rose, lineHeight:1 }}>{flaggedCount}</div>
          <div style={{ fontFamily:Y.sans, fontSize:12.5, fontWeight:600, color:Y.txt, opacity:.85 }}>{tr('trending_count')}</div>
        </div>
      )}

      {/* typology filter */}
      <div style={{ display:'flex', gap:8, overflowX:'auto', paddingBottom:8, marginBottom:16 }}>
        <button onClick={()=>setTy('all')} className="uk-press" style={chip(ty==='all', Y.green)}>{tr('disinfo_all')}</button>
        {Object.entries(DTY).map(([k,v]) => (
          <button key={k} onClick={()=>setTy(k)} className="uk-press" style={chip(ty===k, v.color)}>{tr(v.key)}</button>
        ))}
      </div>

      {items === null && <p style={{ fontFamily:Y.sans, fontSize:13.5, color:Y.mut, fontStyle:'italic' }}>{tr('loading')}</p>}
      {items !== null && list.length === 0 && (
        <div className="uk-card" style={{ background:Y.card, border:`1px dashed ${Y.line}`, borderRadius:16, padding:20, textAlign:'center' }}>
          <p style={{ fontSize:26, margin:'0 0 6px' }}>🚩</p>
          <p style={{ fontFamily:Y.sans, fontSize:13, color:Y.mut, lineHeight:1.6, margin:0 }}>{tr('disinfo_empty')}</p>
        </div>
      )}

      <div style={{ display:'grid', gridTemplateColumns: isDesktop?'1fr 1fr':'1fr', gap:12 }}>
        {list.map(it => {
          const t = DTY[it.typology]
          const acc = t ? t.color : Y.rose
          const pl = DPLAT[it.platform] || { label:it.platform, icon:'•' }
          return (
            <div key={it.id} className="uk-card" style={{ background:Y.card, border:`1px solid ${Y.line}`,
              borderLeft:`4px solid ${acc}`, borderRadius:16, padding:16, alignSelf:'start',
              boxShadow:'none', overflowWrap:'anywhere' }}>
              {canEmbedItem(it) && <div style={{ marginBottom:11 }}><SocialEmbed url={it.url} platform={it.platform} tr={tr} accent={acc} typoColor={acc} /></div>}
              <div style={{ display:'flex', flexWrap:'wrap', gap:7, alignItems:'center', marginBottom:9 }}>
                <span style={{ fontFamily:Y.disp, fontSize:10.5, fontWeight:700, letterSpacing:'.02em', color:Y.on,
                  background:acc, borderRadius:8, padding:'2px 9px' }}>
                  <span aria-hidden style={{ marginRight:4 }}>{pl.icon}</span>{pl.label}
                </span>
                {t && <span style={{ fontFamily:Y.sans, fontSize:10, fontWeight:800, letterSpacing:'.03em',
                  textTransform:'uppercase', color:acc, border:`1px solid ${acc}66`, borderRadius:8, padding:'2px 8px' }}>{tr(t.key)}</span>}
                {it.harm_score >= 7 && <span style={{ fontFamily:Y.sans, fontSize:10, fontWeight:800, color:Y.coral }}>{tr('disinfo_flag')}</span>}
              </div>
              <p style={{ fontFamily:Y.disp, fontSize:16.5, fontWeight:600, color:Y.txt, margin:0, lineHeight:1.32 }}>{it.title}</p>
              {it.snippet && <p style={{ fontFamily:Y.sans, fontSize:13, color:Y.txt, opacity:.75, lineHeight:1.6, margin:'8px 0 0' }}>
                {it.snippet.slice(0,180)}{it.snippet.length>180?'…':''}</p>}
              <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', gap:8, marginTop:11 }}>
                <span style={{ fontFamily:Y.sans, fontSize:10.5, color:Y.mut }}>{it.source_name}{it.published_at ? ' · ' + new Date(it.published_at).toLocaleDateString('en-KE', { month:'short', year:'numeric' }) : ''}</span>
                {it.url && <a href={it.url} target="_blank" rel="noopener noreferrer nofollow"
                  style={{ fontFamily:Y.disp, fontSize:11.5, fontWeight:600, color:acc, textDecoration:'none', whiteSpace:'nowrap' }}>{tr('see_post')}</a>}
              </div>
              {it.is_disinfo && responseFor(it.typology) && (
                <div style={{ marginTop:11, borderTop:`1px solid ${Y.line}`, paddingTop:11 }}>
                  <button onClick={()=>setOpenResp(openResp===it.id?null:it.id)} className="uk-press"
                    style={{ background:'none', border:'none', cursor:'pointer', padding:0, fontFamily:Y.disp, fontSize:13, fontWeight:700, color:Y.green }}>
                    {openResp===it.id ? '▲ ' : '✓ '}{tr('the_truth')}
                  </button>
                  {openResp===it.id && (() => { const r = responseFor(it.typology); return (
                    <div style={{ marginTop:8 }}>
                      <p style={{ fontFamily:Y.sans, fontSize:13, color:Y.txt, opacity:.9, lineHeight:1.6, margin:0 }}>{r.response}</p>
                      {Array.isArray(r.sources) && r.sources.length > 0 && (
                        <div style={{ marginTop:8 }}>
                          {r.sources.map((s, i) => <a key={i} href={s.url} target="_blank" rel="noopener noreferrer"
                            style={{ display:'block', fontFamily:Y.sans, fontSize:11, fontWeight:600, color:Y.teal, textDecoration:'none', margin:'3px 0' }}>↗ {s.label}</a>)}
                        </div>
                      )}
                    </div>
                  )})()}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {items !== null && list.length > 0 && (
        <p style={{ fontFamily:Y.sans, fontSize:11.5, color:Y.mut, lineHeight:1.6, margin:'18px 4px 0', textAlign:'center' }}>
          {tr('disinfo_footer')}
        </p>
      )}
    </div>
  )
}

// ── Catch the Latest: plain-language breakdowns of new rulings, laws, policies
// and methods. Rows live in ukweli_updates (EN/SW share a group_key); the open
// item is kept in the URL (#disinfo/latest-<group>) so readers keep their place.
const KIND_COLOR = { ruling:Y.gold, law:Y.teal, bill:Y.coral, policy:Y.green, method:Y.green, guidance:Y.teal, service:Y.green }
function CatchTheLatest({ tr, lang, isDesktop, item, setItem }) {
  const [rows, setRows] = useState(null)
  const [showAll, setShowAll] = useState(false)
  const [kind, setKind] = useState('all')
  useEffect(() => {
    sb.from('ukweli_updates').select('*').eq('active', true)
      .order('pinned', { ascending:false }).order('happened_on', { ascending:false })
      .then(({ data, error }) => setRows(error ? [] : (data || [])))
  }, [])
  // One card per group: the reader's language, else English.
  const groups = []
  const seen = new Set()
  ;(rows || []).forEach(r => {
    if (seen.has(r.group_key)) return
    const all = (rows || []).filter(x => x.group_key === r.group_key)
    const pick = all.find(x => x.language === lang) || all.find(x => x.language === 'en') || all[0]
    seen.add(r.group_key)
    groups.push({ ...pick, fellBack: pick.language !== lang })
  })
  const open = item && item.startsWith('latest-') ? item.slice(7) : null
  useScrollToItem(open ? 'latest-' + open : null, rows !== null)
  const kinds = [...new Set(groups.map(g => g.kind))]
  const filtered = groups.filter(g => kind === 'all' || g.kind === kind)
  const shown = showAll || open ? filtered : filtered.slice(0, 4)
  if (rows !== null && groups.length === 0) return null

  return (
    <section style={{ marginBottom:28 }} aria-labelledby="uk-latest">
      <p id="uk-latest" style={{ fontFamily:Y.disp, fontSize:22, fontWeight:600, color:Y.txt, margin:'0 0 4px', letterSpacing:'-.01em' }}>
        {tr('latest_title')}
      </p>
      <p style={{ fontFamily:Y.sans, fontSize:13.5, color:Y.txt, opacity:.7, margin:'0 0 14px', lineHeight:1.6 }}>{tr('latest_intro')}</p>
      {kinds.length > 1 && (
        <div style={{ display:'flex', gap:8, overflowX:'auto', paddingBottom:8, marginBottom:10 }}>
          {['all', ...kinds].map(k => (
            <button key={k} onClick={()=>setKind(k)} className="uk-press" style={{ fontFamily:Y.disp, fontSize:12.5, fontWeight:600,
              padding:'6px 12px', borderRadius:20, border:`1px solid ${kind===k ? Y.green : Y.line}`, cursor:'pointer', whiteSpace:'nowrap',
              background: kind===k ? Y.green : 'transparent', color: kind===k ? Y.on : Y.mut }}>
              {k === 'all' ? tr('disinfo_all') : tr('kind_' + k)}
            </button>
          ))}
        </div>
      )}
      {rows === null && <p style={{ fontFamily:Y.sans, fontSize:13.5, color:Y.mut, fontStyle:'italic' }}>{tr('loading')}</p>}
      <div style={{ display:'grid', gridTemplateColumns: isDesktop ? '1fr 1fr' : '1fr', gap:11 }}>
        {shown.map(g => {
          const isOpen = open === g.group_key
          const col = KIND_COLOR[g.kind] || Y.green
          const srcs = Array.isArray(g.sources) ? g.sources : []
          return (
            <article key={g.group_key} id={'uk-item-latest-' + g.group_key} className="uk-card"
              style={{ background:Y.card, border:`1px solid ${Y.line}`, borderLeft:`4px solid ${col}`, borderRadius:16, padding:16, alignSelf:'start' }}>
              <button onClick={()=>setItem(isOpen ? null : 'latest-' + g.group_key)} aria-expanded={isOpen}
                style={{ all:'unset', cursor:'pointer', display:'block', width:'100%' }}>
                <span style={{ display:'flex', gap:8, alignItems:'center', flexWrap:'wrap', marginBottom:7 }}>
                  <span style={{ fontFamily:Y.sans, fontSize:10, fontWeight:800, letterSpacing:'.06em', textTransform:'uppercase',
                    color:Y.on, background:col, borderRadius:7, padding:'2px 8px' }}>{tr('kind_' + g.kind)}</span>
                  {g.date_label && <span style={{ fontFamily:Y.sans, fontSize:11, color:Y.mut }}>{g.date_label}</span>}
                </span>
                <span style={{ display:'block', fontFamily:Y.disp, fontSize:16.5, fontWeight:600, color:Y.txt, lineHeight:1.3 }}>{g.title}</span>
                <span style={{ display:'block', fontFamily:Y.disp, fontSize:12.5, fontWeight:600, color:col, marginTop:9 }}>
                  {isOpen ? tr('close_card') : tr('latest_open') + ' →'}
                </span>
              </button>
              {isOpen && (
                <div style={{ marginTop:12, paddingTop:12, borderTop:`1px solid ${Y.line}` }}>
                  {g.fellBack && <LangNote tr={tr}/>}
                  <Block label={tr('latest_happened')} text={g.what_happened} color={Y.gold}/>
                  <Block label={tr('latest_means')} text={g.what_it_means} color={Y.green}/>
                  <Block label={tr('latest_status')} text={g.status_note} color={Y.teal}/>
                  {g.care_note && (
                    <p style={{ fontFamily:Y.sans, fontSize:12.5, color:Y.txt, background:'rgba(255,111,97,0.10)', border:`1px solid color-mix(in srgb, ${Y.coral} 33%, transparent)`,
                      borderRadius:10, padding:'9px 11px', margin:'0 0 12px', lineHeight:1.55 }}>{g.care_note}</p>
                  )}
                  {srcs.length > 0 && (
                    <div>
                      <p style={{ fontFamily:Y.sans, fontSize:10.5, fontWeight:800, letterSpacing:'.08em', textTransform:'uppercase', color:Y.mut, margin:'0 0 4px' }}>{tr('latest_sources')}</p>
                      {srcs.map((sx, i) => (
                        <a key={i} href={sx.url} target="_blank" rel="noopener noreferrer" style={{ display:'block', fontFamily:Y.sans, fontSize:12,
                          fontWeight:600, color:Y.teal, textDecoration:'none', margin:'3px 0', overflowWrap:'anywhere' }}>↗ {sx.label || sx.url}</a>
                      ))}
                    </div>
                  )}
                  <p style={{ fontFamily:Y.sans, fontSize:11, color:Y.mut, margin:'10px 0 0', lineHeight:1.5 }}>{tr('latest_disclaimer')}</p>
                </div>
              )}
            </article>
          )
        })}
      </div>
      {!showAll && !open && filtered.length > 4 && (
        <button onClick={()=>setShowAll(true)} className="uk-press" style={{ ...ghostBtn, marginTop:12 }}>
          {tr('latest_more')} ({filtered.length - 4})
        </button>
      )}
    </section>
  )
}

// Guess a media type from a pasted URL (uploads set the type explicitly).
const inferMedia = (u) => {
  u = (u || '').toLowerCase()
  if (/youtube\.com|youtu\.be|vimeo\.com|tiktok\.com/.test(u)) return 'embed'
  if (/\.(jpg|jpeg|png|gif|webp|avif|svg)(\?|#|$)/.test(u)) return 'image'
  if (/\.(mp4|webm|mov|m4v)(\?|#|$)/.test(u)) return 'video'
  return 'file'
}
function MythMedia({ url, type, label = 'Open attachment ↗' }) {
  if (!url) return null
  const box = { borderRadius:12, overflow:'hidden', marginBottom:12, border:`1px solid ${Y.line}`, display:'block', width:'100%' }
  if (type === 'image') return <img src={url} alt="" loading="lazy" style={{ ...box, maxHeight:320, objectFit:'cover' }}/>
  if (type === 'video') return <video src={url} controls preload="metadata" style={{ ...box, background:'#000' }}/>
  if (type === 'embed') {
    const yt = ytId(url)
    const src = yt ? `https://www.youtube-nocookie.com/embed/${yt}` : url
    return <div style={{ position:'relative', paddingBottom:'56.25%', height:0, overflow:'hidden', borderRadius:12, marginBottom:12, border:`1px solid ${Y.line}` }}><iframe src={src} style={{ position:'absolute', top:0, left:0, width:'100%', height:'100%', border:0 }} loading="lazy" allow="encrypted-media;picture-in-picture" allowFullScreen title="Embedded media"/></div>
  }
  return <a href={url} target="_blank" rel="noopener noreferrer" style={{ display:'inline-block', fontFamily:Y.disp, fontSize:13, fontWeight:600, color:Y.teal, textDecoration:'none', marginBottom:12 }}>📎 {label}</a>
}

function LangNote({ tr }) {
  return <p style={{ fontFamily:Y.sans, fontSize:12, color:Y.gold, margin:'0 0 12px', fontWeight:600 }}>ⓘ {tr('lang_fallback')}</p>
}

function Block({ label, text, color }) {
  if (!text) return null
  return (
    <div style={{ marginBottom:12 }}>
      <span style={{ display:'inline-block', fontFamily:Y.disp, fontSize:10.5, fontWeight:600, letterSpacing:'.04em',
        textTransform:'uppercase', color:Y.on, background:color, padding:'2px 9px', borderRadius:8, marginBottom:6 }}>{label}</span>
      <p style={{ fontFamily:Y.sans, fontSize:14, color:Y.txt, lineHeight:1.65, margin:0, opacity:.85 }}>{text}</p>
    </div>
  )
}

// ── What is SRHR? / SRHR Ni Nini? — the self-paced community guide at /talk/ ──
// Same site, so the guide shares Ukweli's anonymous visitor id, partner link
// and county; progress through its eight modules is saved on the phone.
// ── Trending: what's spreading now + the myths we've busted (one tab) ─────────
function TrendSwitch({ tr, tab, setTab }) {
  const seg = (on) => ({ fontFamily:Y.disp, fontSize:13.5, fontWeight:600, padding:'9px 16px', borderRadius:12, cursor:'pointer',
    border:'none', background: on ? Y.green : 'transparent', color: on ? Y.on : Y.mut, whiteSpace:'nowrap' })
  return (
    <div role="tablist" style={{ display:'inline-flex', gap:4, padding:4, borderRadius:16, background:Y.card, border:`1px solid ${Y.line}`, marginBottom:18 }}>
      <button role="tab" aria-selected={tab === 'disinfo'} onClick={() => setTab('disinfo')} className="uk-press" style={seg(tab === 'disinfo')}>
        <Icon name="disinfo" size={15} style={{ marginRight:6 }}/>{tr('trend_now')}</button>
      <button role="tab" aria-selected={tab === 'myths'} onClick={() => setTab('myths')} className="uk-press" style={seg(tab === 'myths')}>
        <Icon name="myths" size={15} style={{ marginRight:6 }}/>{tr('myths')}</button>
    </div>
  )
}

// ── Real Talk: the Imaarisha videos, the podcast, and the self-paced guide ────
const RT_AUDIO = ['podcast_episode', 'clip', 'voice_note', 'audiogram']

function RTSection({ id, img, kicker, title, sub, color, icon, children }) {
  return (
    <section id={id} className="uk-card" style={{ background:Y.card, border:`1px solid ${Y.line}`, borderRadius:18, overflow:'hidden', marginBottom:18 }}>
      <div style={{ position:'relative' }}>
        <img src={img} alt="" loading="lazy" style={{ display:'block', width:'100%', aspectRatio:'9 / 4', objectFit:'cover' }}/>
        <div aria-hidden style={{ position:'absolute', inset:0, background:'linear-gradient(180deg, rgba(0,0,0,0) 40%, rgba(0,0,0,.68) 100%)' }}/>
        <span style={{ position:'absolute', left:14, bottom:12, display:'inline-flex', alignItems:'center', gap:8,
          fontFamily:Y.sans, fontSize:11, fontWeight:800, letterSpacing:'.14em', textTransform:'uppercase', color:'#fff', textShadow:'0 1px 3px rgba(0,0,0,.7)' }}>
          <span aria-hidden style={{ width:30, height:30, borderRadius:'50%', background:color, color:'#fff', display:'inline-flex',
            alignItems:'center', justifyContent:'center', fontSize:13, letterSpacing:0 }}>{icon}</span>
          {kicker}
        </span>
      </div>
      <div style={{ padding:'14px 16px 16px' }}>
        <h2 style={{ fontFamily:Y.disp, fontSize:20, fontWeight:600, color:Y.txt, margin:'0 0 4px', letterSpacing:'-.01em' }}>{title}</h2>
        <p style={{ fontFamily:Y.sans, fontSize:13, color:Y.mut, margin:'0 0 12px', lineHeight:1.55 }}>{sub}</p>
        {children}
      </div>
    </section>
  )
}

function RealTalk({ tr, lang, isDesktop, item, setItem }) {
  const open = item, setOpen = setItem          // open episode lives in the URL (#realtalk/m-<slug>)
  const media = useImaarishaMedia(lang)
  useScrollToItem(open, media !== null)
  let n = 0
  try { n = Object.keys(JSON.parse(localStorage.getItem('imaarisha_tk_done') || '{}') || {}).length } catch {}
  const guideLabel = n >= 8 ? tr('talk_done') : n > 0 ? tr('talk_continue').replace('{n}', n) : tr('talk_start')
  const list = (rows) => media === null ? null : rows.length === 0
    ? <p style={{ fontFamily:Y.sans, fontSize:13, color:Y.mut, margin:0, fontStyle:'italic' }}>{tr('rt_soon')}</p>
    : <div style={{ display:'grid', gridTemplateColumns: isDesktop ? '1fr 1fr' : '1fr', gap:8 }}>
        {rows.map(a => <MediaRow key={a.slug} a={a} Y={Y} tr={tr} isOpen={open === 'm-' + a.slug}
          onToggle={() => setOpen(open === 'm-' + a.slug ? null : 'm-' + a.slug)} onCheck={() => setOpen('quiz')}/>)}
      </div>
  const vids = (media || []).filter(a => a.kind === 'video')
  const pods = (media || []).filter(a => RT_AUDIO.includes(a.kind))

  return (
    <div>
      <p style={{ fontFamily:Y.sans, fontSize:13.5, color:Y.txt, opacity:.7, margin:'0 0 18px', lineHeight:1.6, fontWeight:500 }}>{tr('rt_intro')}</p>
      <div style={{ display:'grid', gridTemplateColumns: isDesktop ? '1fr 1fr' : '1fr', gap: isDesktop ? 18 : 0, alignItems:'start' }}>
        <RTSection id="rt-videos" img="/realtalk/videos.webp" kicker={tr('rt_videos_k')} title={tr('rt_videos_t')} sub={tr('rt_videos_s')} color={Y.coral} icon="▶">
          {list(vids)}
        </RTSection>
        <RTSection id="rt-podcast" img="/realtalk/podcast.webp" kicker={tr('rt_pod_k')} title={tr('rt_pod_t')} sub={tr('rt_pod_s')} color={Y.gold} icon="🎧">
          {list(pods)}
        </RTSection>
      </div>
      <RTSection id="rt-guide" img="/realtalk/guide.webp" kicker={tr('talk_kicker')} title={tr('talk_title')} sub={tr('talk_sub')} color={Y.teal} icon="📘">
        {n > 0 && n < 8 && (
          <span aria-hidden style={{ display:'block', height:6, borderRadius:3, background:Y.tint, margin:'0 0 12px', overflow:'hidden' }}>
            <span style={{ display:'block', height:'100%', width:(n / 8 * 100) + '%', background:Y.teal }}/>
          </span>
        )}
        <a href="/talk/" onClick={() => track('open', { tab:'realtalk', item:'talk-guide' })} className="uk-press"
          style={{ display:'inline-flex', alignItems:'center', minHeight:44, fontFamily:Y.disp, fontSize:14, fontWeight:600, color:Y.on,
            background:Y.teal, borderRadius:22, padding:'0 18px', textDecoration:'none' }}>{guideLabel} →</a>
      </RTSection>
      <KnowledgeCheck Y={Y} tr={tr} lang={lang} open={open} setOpen={setOpen}/>
    </div>
  )
}

// ── Learn: real SRHR explainers (from lib/learn.js) ──────────────────────────
function Learn({ tr, lang, isDesktop, item, setItem }) {
  const open = item, setOpen = setItem          // open topic lives in the URL (#learn/<topic>)
  const [vid, setVid] = useSessionState('learn_vid', null)   // which nested video is expanded
  const [db, setDb] = useState([])
  useEffect(() => {
    sb.from('ukweli_learn').select('*').eq('active', true).order('sort_order').then(({ data }) => setDb(data || []))
  }, [])

  // Media (Imara TV videos, articles) attach to one of the six themes via `topic`
  // and render INSIDE that theme's card. Rows without a topic stay standalone.
  const CATS = new Set(['contraception','consent','hiv','rights','gbv','body','mental'])
  // A video can have EN/SW/Sheng versions sharing a group_key: show the reader's
  // language, else English, else whatever exists — one card per video.
  const pickLang = (rows) => {
    const g = {}
    rows.forEach(d => { const k = d.group_key || d.id; (g[k] = g[k] || []).push(d) })
    return Object.values(g).map(list => list.find(d => d.language === lang) || list.find(d => d.language === 'en') || list[0])
  }
  const mediaByTopic = {}
  pickLang(db.filter(d => d.topic && CATS.has(d.topic) && d.media_url)).forEach(d => {
    (mediaByTopic[d.topic] = mediaByTopic[d.topic] || []).push(d)
  })
  Object.values(mediaByTopic).forEach(a => a.sort((x, y) => (x.sort_order || 0) - (y.sort_order || 0)))

  const staticTopics = LEARN.map(topic => {
    const t = topic[lang] || topic.en
    return { key:topic.id, color:topic.color, emoji:topic.emoji, title:t.title, intro:t.intro, points:t.points, media:mediaByTopic[topic.id] || [], single:null }
  })
  // Standalone cards: grouped ones (videos) pick a language per card; hand-made
  // topics without a group keep the old rule (this language, else English).
  const standalone = db.filter(d => !d.topic || !CATS.has(d.topic))
  const grouped = pickLang(standalone.filter(d => d.group_key))
  const plain = standalone.filter(d => !d.group_key)
  const sLang = plain.filter(d => d.language === lang)
  const sRows = [...(sLang.length ? sLang : plain.filter(d => d.language === 'en')), ...grouped]
  const dbTopics = sRows.map(d => ({ key:'db-'+d.id, color:d.color || Y.green, emoji:d.emoji || '📖', title:d.title, intro:d.intro || '', points:Array.isArray(d.points) ? d.points : [], media:[], single:{ url:d.media_url, type:d.media_type } }))
  const topics = [...staticTopics, ...dbTopics]
  useScrollToItem(open, true)

  return (
    <div>
      <p style={{ fontFamily:Y.sans, fontSize:13.5, color:Y.txt, opacity:.7, margin:'0 0 18px', lineHeight:1.6, fontWeight:500 }}>
        {tr('learn_intro')}
      </p>
      <div style={{ display:'grid', gridTemplateColumns: isDesktop?'1fr 1fr':'1fr', gap:12 }}>
        {topics.map(topic => {
          const isOpen = open === topic.key
          return (
            <div key={topic.key} id={'uk-item-' + topic.key} className="uk-card" style={{ background:Y.card, border:`1px solid ${Y.line}`,
              borderTop:`3px solid ${topic.color}`, borderRadius:16, overflow:'hidden', alignSelf:'start',
              boxShadow:'none' }}>
              <button onClick={()=>setOpen(isOpen?null:topic.key)} className="uk-press"
                style={{ width:'100%', textAlign:'left', cursor:'pointer', border:'none', background:'transparent',
                  display:'flex', alignItems:'center', gap:13, padding:'15px 16px' }}>
                <span style={{ width:44, height:44, borderRadius:13, flexShrink:0, fontSize:22,
                  display:'flex', alignItems:'center', justifyContent:'center',
                  background:topic.color + '26', border:`1px solid ${topic.color}55` }}>{topic.emoji}</span>
                <span style={{ flex:1 }}>
                  <span style={{ display:'block', fontFamily:Y.disp, fontSize:16.5, fontWeight:600, color:Y.txt, lineHeight:1.2 }}>{topic.title}</span>
                  <span style={{ display:'block', fontFamily:Y.sans, fontSize:12, color:Y.mut, marginTop:3, lineHeight:1.45 }}>{topic.intro}</span>
                </span>
                <span style={{ fontFamily:Y.disp, fontSize:18, color:topic.color, fontWeight:600 }}>{isOpen ? '–' : '+'}</span>
              </button>
              {isOpen && (
                <div style={{ padding:'2px 16px 16px' }}>
                  {topic.single && topic.single.url && <MythMedia url={topic.single.url} type={topic.single.type} label={tr('open_attachment')}/>}
                  {topic.points.map(([head, body], j) => (
                    <div key={j} style={{ marginBottom:12, paddingLeft:13, borderLeft:`3px solid ${topic.color}66` }}>
                      <p style={{ fontFamily:Y.disp, fontSize:14, fontWeight:600, color:topic.color, margin:'0 0 3px' }}>{head}</p>
                      <p style={{ fontFamily:Y.sans, fontSize:13.5, color:Y.txt, lineHeight:1.65, margin:0, opacity:.82 }}>{body}</p>
                    </div>
                  ))}
                  {topic.media.length > 0 && (
                    <div style={{ marginTop:6, borderTop:`1px solid ${Y.line}`, paddingTop:12 }}>
                      <p style={{ fontFamily:Y.sans, fontSize:10.5, fontWeight:800, letterSpacing:'.12em', textTransform:'uppercase', color:topic.color, margin:'0 0 8px' }}>
                        &#9654; {tr('watch_learn')}
                      </p>
                      {topic.media.map(mv => {
                        const vOpen = vid === mv.id
                        return (
                          <div key={mv.id} style={{ marginBottom:8 }}>
                            <button onClick={()=>setVid(vOpen?null:mv.id)} className="uk-press"
                              style={{ width:'100%', textAlign:'left', cursor:'pointer', border:`1px solid ${Y.line}`, borderRadius:10,
                                background:'transparent', color:Y.txt, fontFamily:Y.sans, fontSize:13, fontWeight:600, padding:'9px 11px',
                                display:'flex', alignItems:'center', gap:9 }}>
                              <span style={{ color:topic.color }}>{vOpen ? '▾' : '▸'}</span>
                              <span style={{ flex:1 }}>{mv.title}</span>
                            </button>
                            {vOpen && (
                              <div style={{ marginTop:8 }}>
                                <MythMedia url={mv.media_url} type={mv.media_type || 'embed'} label={tr('open_attachment')}/>
                                <p style={{ fontFamily:Y.sans, fontSize:10.5, color:Y.mut, margin:'5px 2px 0' }}>{tr('video_credit')}</p>
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
      <KnowledgeCheck Y={Y} tr={tr} lang={lang} open={open} setOpen={setOpen}/>
      <p style={{ fontFamily:Y.sans, fontSize:11.5, color:Y.mut, lineHeight:1.6, margin:'18px 4px 0', textAlign:'center' }}>
        {tr('learn_footer')}
      </p>
    </div>
  )
}

// ── Hebu Fika: youth-rated access to SRHR services, by county ────────────────
function Fika({ tr, lang, isDesktop, item, setItem }) {
  // Selected county lives in the URL (#fika/Kisumu) so you come back to it.
  const county = KENYA_COUNTIES.includes(item) ? item : 'Nairobi'
  const setCounty = (c) => setItem(c)
  const [facilities, setFacilities] = useState(null)
  const [reviews, setReviews] = useState([])
  const [usingFallback, setUsingFallback] = useState(false)
  const [submitOpen, setSubmitOpen] = useState(false)
  const [suggestOpen, setSuggestOpen] = useState(false)
  const [indicator, setIndicator] = useState(null)   // tracker: Youth Friendliness of SRHR Facilities

  const load = () => {
    sb.from('fika_facilities').select('*').then(({ data, error }) => {
      if (!error && data && data.length) { setFacilities(data); setUsingFallback(false) }
      else { setFacilities(FACILITIES_FALLBACK); setUsingFallback(true) }
    }).catch(() => { setFacilities(FACILITIES_FALLBACK); setUsingFallback(true) })
    sb.from('fika_reviews').select('*').eq('status','published')
      .order('created_at',{ascending:false}).then(({ data }) => setReviews(data || []))
  }
  useEffect(load, [])

  useEffect(() => {
    sb.from('tracker_indicators').select('name,current_value,unit').then(({ data }) => {
      const row = (data || []).find(r => /youth friendliness/i.test(r.name))
      setIndicator(row ? { val: row.current_value, unit: row.unit || '%' } : { val: 38, unit: '%' })
    }).catch(() => setIndicator({ val: 38, unit: '%' }))
  }, [])

  const allFacilities = facilities || []
  const coveredCounties = new Set(allFacilities.map(f => f.county)).size

  const byFac = {}
  reviews.forEach(r => { (byFac[r.facility_id] = byFac[r.facility_id] || []).push(r) })

  const ranked = (facilities || [])
    .filter(f => f.county === county)
    .map(f => {
      const rs = byFac[f.id] || []
      const avg = rs.length ? rs.reduce((s,r)=>s+r.rating,0)/rs.length : null
      const tally = {}
      rs.forEach(r => (r.attributes||[]).forEach(a => { tally[a] = (tally[a]||0)+1 }))
      const praised = Object.entries(tally).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([k])=>k)
      return { ...f, avg, count: rs.length, recent: rs.slice(0,2), praised }
    })
    .sort((a,b) => (b.avg ?? -1) - (a.avg ?? -1) || (b.verified?1:0) - (a.verified?1:0))
    .slice(0, 5)

  const countyFacilities = (facilities || []).filter(f => f.county === county)

  return (
    <div>
      <p style={{ fontFamily:Y.sans, fontSize:13.5, color:Y.txt, opacity:.7, margin:'0 0 16px', lineHeight:1.6, fontWeight:500 }}>
        {tr('fika_intro')}
      </p>

      {/* Map + tracker indicator */}
      <div className="uk-card" style={{ background:Y.card, border:`1px solid ${Y.line}`, borderTop:`3px solid ${Y.gold}`,
        borderRadius:16, padding:16, marginBottom:18, boxShadow:'none' }}>
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'baseline', gap:10, marginBottom:4 }}>
          <SectionLabel color={Y.gold}>{tr('fika_map_title')}</SectionLabel>
          <span style={{ fontFamily:Y.sans, fontSize:10.5, color:Y.mut }}>{tr('fika_tap_county')}</span>
        </div>
        <div style={{ display:'grid', gridTemplateColumns:'repeat(3,1fr)', gap:8, margin:'4px 0 12px' }}>
          <MiniStat v={indicator ? `${indicator.val}${indicator.unit==='%'?'%':''}` : '—'} l={tr('fika_indicator')} color={Y.green}/>
          <MiniStat v={allFacilities.length} l={tr('fika_mapped')} color={Y.teal}/>
          <MiniStat v={coveredCounties} l={tr('fika_counties_live')} color={Y.gold}/>
        </div>
        <KenyaMap facilities={allFacilities} selected={county} onSelect={setCounty}
          accent={Y.gold} mut={Y.mut} txt={Y.txt}/>
      </div>

      <div style={{ display:'flex', gap:10, alignItems:'center', flexWrap:'wrap', marginBottom:18 }}>
        <label style={{ fontFamily:Y.disp, fontSize:12, fontWeight:600, letterSpacing:'.06em',
          textTransform:'uppercase', color:Y.gold }}>{tr('fika_county')}</label>
        <select value={county} onChange={e=>setCounty(e.target.value)}
          style={{ flex:'1 1 180px', fontFamily:Y.sans, fontSize:14, fontWeight:600, color:Y.txt,
            background:Y.card2, border:`1px solid ${Y.line}`, borderRadius:12, padding:'10px 12px', outline:'none' }}>
          {KENYA_COUNTIES.map(c => <option key={c} value={c} style={{ background:Y.bg }}>{c}</option>)}
        </select>
        <button onClick={()=>setSubmitOpen(true)} className="uk-press"
          style={{ fontFamily:Y.disp, fontSize:13, fontWeight:600, padding:'10px 16px', borderRadius:12, border:'none',
            cursor:'pointer', color:Y.on, background:Y.gold }}>
          {tr('fika_share')}
        </button>
      </div>

      <SectionLabel color={Y.gold}>{tr('fika_top')} {county}</SectionLabel>

      {facilities === null && <p style={{ fontFamily:Y.sans, fontSize:13.5, color:Y.mut, fontStyle:'italic' }}>{tr('loading')}</p>}
      {facilities !== null && ranked.length === 0 && (
        <div className="uk-card" style={{ background:Y.card, border:`1px dashed ${Y.line}`, borderRadius:16, padding:20, textAlign:'center' }}>
          <p style={{ fontSize:26, margin:'0 0 6px' }}>📍</p>
          <p style={{ fontFamily:Y.disp, fontSize:16, fontWeight:600, color:Y.txt, margin:'0 0 5px' }}>{tr('fika_empty_title')}</p>
          <p style={{ fontFamily:Y.sans, fontSize:13, color:Y.mut, lineHeight:1.6, margin:0 }}>{tr('fika_empty_body')}</p>
        </div>
      )}

      <div style={{ display:'grid', gridTemplateColumns: isDesktop?'1fr 1fr':'1fr', gap:12 }}>
        {ranked.map((f, i) => {
          const ft = FACILITY_TYPES[f.kind] || FACILITY_TYPES.public
          return (
            <div key={f.id} className="uk-card" style={{ background:Y.card, border:`1px solid ${Y.line}`,
              borderLeft:`4px solid ${ft.color}`, borderRadius:16, padding:16, alignSelf:'start',
              boxShadow:'none' }}>
              <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', gap:10 }}>
                <div>
                  <p style={{ fontFamily:Y.disp, fontSize:16.5, fontWeight:600, color:Y.txt, margin:0, lineHeight:1.25 }}>
                    <span style={{ color:ft.color, marginRight:5 }}>{i+1}.</span>{f.name}
                  </p>
                  <p style={{ fontFamily:Y.sans, fontSize:11.5, color:Y.mut, margin:'3px 0 0' }}>📍 {f.area} · {f.county}</p>
                </div>
                {f.verified && <span style={{ fontFamily:Y.sans, fontSize:9.5, fontWeight:800, color:Y.green,
                  border:`1px solid ${Y.green}`, borderRadius:8, padding:'2px 7px', whiteSpace:'nowrap' }}>{tr('known')}</span>}
              </div>

              <div style={{ display:'flex', alignItems:'center', gap:8, margin:'10px 0' }}>
                <Stars value={f.avg}/>
                <span style={{ fontFamily:Y.sans, fontSize:11.5, color:Y.mut }}>
                  {f.avg ? `${f.avg.toFixed(1)} · ${f.count} ${f.count===1?tr('fika_review'):tr('fika_reviews')}` : tr('fika_no_ratings')}
                </span>
              </div>

              <div style={{ display:'flex', flexWrap:'wrap', gap:6 }}>
                <span style={{ fontFamily:Y.sans, fontSize:10, fontWeight:800, color:ft.color,
                  background:ft.color+'22', border:`1px solid ${ft.color}55`, borderRadius:10, padding:'2px 9px' }}>{tr('ft_' + (FACILITY_TYPES[f.kind] ? f.kind : 'public'))}</span>
                {(f.services||[]).map((s,j) => (
                  <span key={j} style={{ fontFamily:Y.sans, fontSize:10.5, fontWeight:600, color:Y.txt, opacity:.8,
                    background:Y.tint, border:`1px solid ${Y.line}`, borderRadius:10, padding:'2px 9px' }}>{s}</span>
                ))}
              </div>

              <FacilityFacts f={f} tr={tr}/>

              {f.praised.length > 0 && (
                <div style={{ marginTop:10 }}>
                  <span style={{ fontFamily:Y.sans, fontSize:10, fontWeight:800, letterSpacing:'.04em',
                    textTransform:'uppercase', color:Y.mut }}>{tr('fika_praise')}: </span>
                  <span style={{ display:'inline-flex', flexWrap:'wrap', gap:5, marginTop:5 }}>
                    {f.praised.map(a => (
                      <span key={a} style={{ fontFamily:Y.sans, fontSize:10.5, fontWeight:700, color:Y.green,
                        background:'rgba(63,224,160,0.12)', border:`1px solid color-mix(in srgb, ${Y.green} 27%, transparent)`, borderRadius:10, padding:'2px 9px' }}>
                        {tr('attr_' + a)}
                      </span>
                    ))}
                  </span>
                </div>
              )}

              {f.recent.length > 0 && (
                <div style={{ marginTop:12, paddingTop:11, borderTop:`1px solid ${Y.line}` }}>
                  {f.recent.map(r => (
                    <div key={r.id} style={{ marginBottom:8 }}>
                      <span style={{ fontFamily:Y.sans, fontSize:11, color:Y.gold, fontWeight:700 }}>{'★'.repeat(r.rating)}</span>
                      <p style={{ fontFamily:Y.sans, fontSize:12.5, color:Y.txt, opacity:.82, lineHeight:1.55, margin:'2px 0 0' }}>“{r.comment}”</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>

      <div style={{ textAlign:'center', marginTop:18 }}>
        <button onClick={()=>setSuggestOpen(true)} className="uk-press"
          style={{ fontFamily:Y.disp, fontSize:13, fontWeight:600, padding:'10px 18px', borderRadius:12, cursor:'pointer',
            border:`1px solid ${Y.gold}`, background:'transparent', color:Y.gold }}>
          + {tr('fika_suggest')}
        </button>
      </div>

      <p style={{ fontFamily:Y.sans, fontSize:11.5, color:Y.mut, lineHeight:1.6, margin:'16px 4px 0', textAlign:'center' }}>
        {tr('fika_footer')}
      </p>

      {submitOpen && (
        <FikaSubmit tr={tr} lang={lang} county={county} facilities={countyFacilities}
          canWrite={!usingFallback} onClose={()=>setSubmitOpen(false)} onDone={load}/>
      )}
      {suggestOpen && (
        <FikaSuggest tr={tr} lang={lang} county={county} canWrite={!usingFallback}
          onClose={()=>setSuggestOpen(false)}/>
      )}
    </div>
  )
}

// ── Suggest a missing service — anonymous, admin-reviewed ────────────────────
function FikaSuggest({ tr, lang, county, canWrite, onClose }) {
  const [name, setName] = useState('')
  const [cnty, setCnty] = useState(county)
  const [area, setArea] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [sent, setSent] = useState(false)
  const [tsToken, setTsToken] = useState('')

  const submit = async () => {
    if (!name.trim() || !cnty) { setMsg(tr('fika_suggest_need')); return }
    if (!canWrite) { setMsg(tr('fika_soon')); return }
    if (!tsToken) { setMsg(tr('fika_verify') || 'Please complete the verification.'); return }
    setBusy(true); setMsg('')
    const { error } = await tsInsert(sb, 'fika_suggestions', {
      name: name.trim(), county: cnty, area: area.trim() || null, note: note.trim() || null,
      language: lang,
    }, tsToken)
    setBusy(false)
    if (error) { setMsg(error.message); resetTurnstile(); setTsToken(''); return }
    track('fika_suggest', { tab: 'fika', item: cnty })
    setSent(true)
  }

  return (
    <div onClick={onClose} style={{ position:'fixed', inset:0, background:'rgba(4,18,14,0.7)', zIndex:50,
      display:'flex', alignItems:'center', justifyContent:'center', padding:16 }}>
      <div onClick={e=>e.stopPropagation()} style={{ background:Y.card, border:`1px solid ${Y.line}`,
        borderRadius:18, padding:22, width:'100%', maxWidth:420, boxShadow:'0 20px 50px rgba(0,0,0,0.5)' }}>
        <p style={{ fontFamily:Y.disp, fontSize:19, fontWeight:600, color:Y.txt, margin:'0 0 2px' }}>{tr('fika_suggest_title')}</p>
        <p style={{ fontFamily:Y.sans, fontSize:12, color:Y.mut, margin:'0 0 14px' }}>{tr('ask_privacy')}</p>

        {sent ? (
          <>
            <p style={{ fontFamily:Y.sans, fontSize:14, color:Y.txt, lineHeight:1.6, fontWeight:500, margin:'0 0 14px' }}>{tr('fika_suggest_sent')}</p>
            <button onClick={onClose} className="uk-press" style={{ width:'100%', fontFamily:Y.disp, fontSize:14, fontWeight:600,
              padding:'12px 0', borderRadius:12, border:'none', color:Y.on, cursor:'pointer',
              background:Y.green }}>{tr('close_card')}</button>
          </>
        ) : (
          <>
            <input value={name} onChange={e=>setName(e.target.value)} placeholder={tr('fika_suggest_name')}
              style={fikaInput}/>
            <select value={cnty} onChange={e=>setCnty(e.target.value)} style={{ ...fikaInput, appearance:'auto' }}>
              {KENYA_COUNTIES.map(c => <option key={c} value={c} style={{ background:Y.bg }}>{c}</option>)}
            </select>
            <input value={area} onChange={e=>setArea(e.target.value)} placeholder={tr('fika_suggest_area')} style={fikaInput}/>
            <textarea value={note} onChange={e=>setNote(e.target.value)} placeholder={tr('fika_suggest_note')}
              style={{ ...fikaInput, minHeight:74, resize:'vertical' }}/>
            {msg && <p style={{ fontFamily:Y.sans, fontSize:12, color:Y.coral, margin:'2px 0 0', lineHeight:1.5 }}>{msg}</p>}
            {canWrite && <TurnstileWidget onVerify={setTsToken} />}
            <div style={{ display:'flex', gap:8, marginTop:14 }}>
              <button onClick={onClose} className="uk-press" style={{ flex:1, fontFamily:Y.disp, fontSize:14, fontWeight:600,
                padding:'12px 0', borderRadius:12, border:`1px solid ${Y.line}`, background:'transparent', color:Y.mut, cursor:'pointer' }}>
                {tr('close_card')}
              </button>
              <button onClick={submit} disabled={busy || (canWrite && !tsToken)} className="uk-press" style={{ flex:1, fontFamily:Y.disp, fontSize:14, fontWeight:600,
                padding:'12px 0', borderRadius:12, border:'none', color:Y.on, cursor:'pointer',
                background:Y.gold, opacity:(canWrite && !tsToken)?0.5:1 }}>
                {busy ? tr('ask_sending') : tr('fika_suggest_title')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

// Cost, hours, contact and age info for a facility (youth asked to see costs
// before travelling). Unknown cost is said plainly rather than left blank.
const COST_COLOR = { free:Y.green, subsidised:Y.teal, paid:Y.gold, varies:Y.gold }
function FacilityFacts({ f, tr }) {
  const row = (icon, text) => (
    <p style={{ fontFamily:Y.sans, fontSize:12, color:Y.txt, opacity:.85, margin:'4px 0 0', lineHeight:1.5, overflowWrap:'anywhere' }}>
      <span aria-hidden style={{ marginRight:6 }}>{icon}</span>{text}
    </p>)
  const cc = COST_COLOR[f.cost_level]
  return (
    <div style={{ margin:'10px 0 2px' }}>
      <p style={{ margin:0 }}>
        <span style={{ fontFamily:Y.sans, fontSize:11, fontWeight:800, borderRadius:10, padding:'3px 10px',
          color: cc || Y.mut, border:`1px solid ${(cc || Y.mut)}66`, background:(cc || Y.mut)+'14' }}>
          💳 {f.cost_level ? tr('cost_' + f.cost_level) : tr('cost_unknown')}
        </span>
        {f.cost_note && <span style={{ fontFamily:Y.sans, fontSize:11.5, color:Y.mut, marginLeft:8 }}>{f.cost_note}</span>}
      </p>
      {f.hours && row('🕘', `${tr('fika_hours')}: ${f.hours}`)}
      {f.age_note && row('🎂', `${tr('fika_age')}: ${f.age_note}`)}
      {f.phone && row('📞', <a href={'tel:' + String(f.phone).replace(/[^+0-9]/g, '')} style={{ color:Y.teal, fontWeight:700, textDecoration:'none' }}>{tr('fika_call')} {f.phone}</a>)}
      {f.last_verified && <p style={{ fontFamily:Y.sans, fontSize:10.5, color:Y.mut, margin:'5px 0 0' }}>{tr('fika_checked')}: {new Date(f.last_verified).toLocaleDateString('en-KE', { month:'short', year:'numeric' })}</p>}
    </div>
  )
}

const fikaInput = {
  width:'100%', boxSizing:'border-box', fontFamily:'inherit', fontSize:13.5, color:Y.txt,
  background:Y.bg, border:`1px solid ${Y.line}`, borderRadius:12, padding:'11px 12px',
  outline:'none', marginBottom:10,
}

function MiniStat({ v, l, color }) {
  return (
    <div style={{ background:Y.tint, border:`1px solid ${Y.line}`, borderRadius:12, padding:'10px 11px' }}>
      <div style={{ fontFamily:Y.disp, fontSize:21, fontWeight:600, color, lineHeight:1 }}>{v}</div>
      <div style={{ fontFamily:Y.sans, fontSize:9.5, color:Y.mut, marginTop:3, lineHeight:1.3 }}>{l}</div>
    </div>
  )
}

function Stars({ value }) {
  const v = value || 0
  return (
    <span style={{ fontSize:14, letterSpacing:'1px', lineHeight:1 }} aria-label={`${v.toFixed(1)} of 5`}>
      {[1,2,3,4,5].map(n => (
        <span key={n} style={{ color: n <= Math.round(v) ? Y.gold : Y.dim }}>★</span>
      ))}
    </span>
  )
}

function FikaSubmit({ tr, lang, county, facilities, canWrite, onClose, onDone }) {
  const [facilityId, setFacilityId] = useState(facilities[0]?.id || '')
  const [rating, setRating] = useState(0)
  const [attrs, setAttrs] = useState([])
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [tsToken, setTsToken] = useState('')

  const toggleAttr = (k) => setAttrs(a => a.includes(k) ? a.filter(x=>x!==k) : [...a, k])

  const submit = async () => {
    if (!facilityId || !rating) { setMsg(tr('fika_need')); return }
    if (!canWrite) { setMsg(tr('fika_soon')); return }
    if (!tsToken) { setMsg(tr('fika_verify') || 'Please complete the verification.'); return }
    setBusy(true); setMsg('')
    const { error } = await tsInsert(sb, 'fika_reviews', {
      facility_id: facilityId, rating, attributes: attrs, comment: comment.trim() || null, language: lang,
    }, tsToken)
    setBusy(false)
    if (error) { setMsg(error.message); resetTurnstile(); setTsToken(''); return }
    track('fika_review', { tab: 'fika', item: county })
    onDone?.(); onClose()
  }

  return (
    <div onClick={onClose} style={{ position:'fixed', inset:0, background:'rgba(4,18,14,0.7)', zIndex:50,
      display:'flex', alignItems:'center', justifyContent:'center', padding:16 }}>
      <div onClick={e=>e.stopPropagation()} style={{ background:Y.card, border:`1px solid ${Y.line}`,
        borderRadius:18, padding:22, width:'100%', maxWidth:420, boxShadow:'0 20px 50px rgba(0,0,0,0.5)' }}>
        <p style={{ fontFamily:Y.disp, fontSize:19, fontWeight:600, color:Y.txt, margin:'0 0 2px' }}>{tr('fika_share')}</p>
        <p style={{ fontFamily:Y.sans, fontSize:12, color:Y.mut, margin:'0 0 14px' }}>{county} · {tr('ask_privacy')}</p>

        <select value={facilityId} onChange={e=>setFacilityId(e.target.value)}
          style={{ width:'100%', fontFamily:Y.sans, fontSize:13.5, color:Y.txt, background:Y.card2,
            border:`1px solid ${Y.line}`, borderRadius:12, padding:'11px 12px', outline:'none', marginBottom:12 }}>
          {facilities.length === 0 && <option value="">{tr('fika_no_facilities')}</option>}
          {facilities.map(f => <option key={f.id} value={f.id} style={{ background:Y.bg }}>{f.name}</option>)}
        </select>

        <div style={{ display:'flex', gap:6, marginBottom:14 }}>
          {[1,2,3,4,5].map(n => (
            <button key={n} onClick={()=>setRating(n)} className="uk-press"
              style={{ fontSize:26, lineHeight:1, background:'none', border:'none', cursor:'pointer',
                color: n <= rating ? Y.gold : Y.dim }}>★</button>
          ))}
        </div>

        <p style={{ fontFamily:Y.disp, fontSize:11.5, fontWeight:600, letterSpacing:'.04em', textTransform:'uppercase',
          color:Y.mut, margin:'0 0 8px' }}>{tr('fika_whatgood')}</p>
        <div style={{ display:'flex', flexWrap:'wrap', gap:7, marginBottom:14 }}>
          {ATTRIBUTES.map(([k]) => {
            const on = attrs.includes(k)
            return (
              <button key={k} onClick={()=>toggleAttr(k)} className="uk-press"
                style={{ fontFamily:Y.sans, fontSize:11.5, fontWeight:700, padding:'6px 11px', borderRadius:20, cursor:'pointer',
                  border:`1px solid ${on?Y.green:Y.line}`, background: on?'rgba(63,224,160,0.16)':'transparent',
                  color: on?Y.green:Y.mut }}>{tr('attr_' + k)}</button>
            )
          })}
        </div>

        <textarea value={comment} onChange={e=>setComment(e.target.value)} placeholder={tr('fika_comment_ph')}
          style={{ width:'100%', minHeight:80, resize:'vertical', background:Y.bg, border:`1px solid ${Y.line}`,
            borderRadius:12, padding:'12px', color:Y.txt, fontFamily:Y.sans, fontSize:13.5, outline:'none', lineHeight:1.5 }}/>
        {msg && <p style={{ fontFamily:Y.sans, fontSize:12, color:Y.coral, margin:'10px 0 0', lineHeight:1.5 }}>{msg}</p>}
        {canWrite && <TurnstileWidget onVerify={setTsToken} />}
        <div style={{ display:'flex', gap:8, marginTop:14 }}>
          <button onClick={onClose} className="uk-press" style={{ flex:1, fontFamily:Y.disp, fontSize:14, fontWeight:600,
            padding:'12px 0', borderRadius:12, border:`1px solid ${Y.line}`, background:'transparent', color:Y.mut, cursor:'pointer' }}>
            {tr('close_card')}
          </button>
          <button onClick={submit} disabled={busy || (canWrite && !tsToken)} className="uk-press" style={{ flex:1, fontFamily:Y.disp, fontSize:14, fontWeight:600,
            padding:'12px 0', borderRadius:12, border:'none', color:Y.on, cursor:'pointer',
            background:Y.gold, opacity:(canWrite && !tsToken)?0.5:1 }}>
            {busy ? tr('ask_sending') : tr('fika_share')}
          </button>
        </div>
      </div>
    </div>
  )
}

function SectionLabel({ children, color }) {
  return <p style={{ fontFamily:Y.disp, fontSize:12, fontWeight:600, letterSpacing:'.08em',
    textTransform:'uppercase', color, margin:'0 0 13px' }}>{children}</p>
}
