import { useState, useEffect } from 'react'
import { sb, C, timeAgo, toast, notifyMembers, cleanText } from '../lib/supabase'
import { ScreenTitle, SectionLabel, Chip, Btn, inputStyle } from '../lib/components'
import { MatchNotifyModal, NotifyButton } from '../lib/matchNotify'
import { UkweliUsage } from '../lib/ukweliUsage'
import { CampaignLibrary, CampaignVoices, CampaignReports, CampaignRapid, CampaignDashboard } from '../lib/campaign'
import { UkweliFeedback, countNewFeedback } from '../lib/ukweliFeedback'
import { usePersisted, getPersisted, setPersisted, scrollToWork } from '../lib/persist'

// ── 👑 Admin — visible only to profiles.is_admin (enforced by RLS server-side) ─
export default function Admin({ session, bottomTabs }) {
  // Open a specific desk when routed from a Pulse activity row (#admin/<desk>).
  const deskFromHash = () => { const m = (typeof window !== 'undefined' ? window.location.hash : '').match(/#admin\/([a-z]+)/); return m ? m[1] : null }
  // Desk: from the hash (#admin/uliza) → else the last desk you had open → Activity.
  const [view, setView] = useState(() => deskFromHash() || getPersisted('view', 'activity'))
  useEffect(() => {
    setPersisted('view', view)
    try {
      const h = '#admin/' + view
      if (window.location.hash !== h) history.replaceState(null, '', window.location.pathname + window.location.search + h)
    } catch { /* ignore */ }
  }, [view])
  useEffect(() => {
    const onHash = () => { const d = deskFromHash(); if (d) setView(d) }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const [counts, setCounts] = useState({ uliza: 0, fika: 0, unado: 0, resources: 0, feedback: 0 })

  const loadCounts = async () => {
    const head = (t, s) => sb.from(t).select('id', { count: 'exact', head: true }).eq('status', s)
    // Opportunities: count only the ones the Submissions desk actually shows
    // (not duplicates, not off-region / expired / off-topic), so the badge
    // matches what's waiting for a decision.
    const oppsNeeding = Promise.all([
      sb.from('opportunities').select('title,org,description,deadline,link').eq('status', 'pending').limit(2000),
      sb.from('opportunities').select('title,link').eq('status', 'rejected').limit(1000),
    ]).then(([p, r]) => triageOpps(p.data || [], rejectedOppKeys(r.data)).relevant.length, () => 0)
    const [u, r, g, n, res, opp, ev, fb, req] = await Promise.all([
      head('uliza_questions', 'pending'),
      head('fika_reviews', 'pending'),
      head('fika_suggestions', 'pending'),
      head('unado_posts', 'pending'),
      head('resources', 'pending'),
      oppsNeeding,
      head('events', 'pending'),
      countNewFeedback(),
      head('resource_requests', 'pending'),
    ])
    setCounts({ uliza: u.count || 0, fika: (r.count || 0) + (g.count || 0), unado: n.count || 0,
      resources: (res.count || 0) + opp + (ev.count || 0) + (req.count || 0), feedback: fb })
  }
  useEffect(() => { loadCounts() }, [view])

  // Desks grouped into four control-room sections. In the standalone Admin PWA
  // (bottomTabs) the four sections live in a fixed bottom tab bar, like the
  // FemSaidia / Mazingira admin apps; the integrated desktop hub shows them as a
  // top chip row instead. Either way, a multi-desk section shows a sub-desk row.
  const GROUPS = [
    { id:'directory', icon:'📇', short:'Directory', label:'📇 Directory', desks:[
      ['activity','● Activity'], ['metrics','📊 Metrics'], ['members','👥 Members'] ] },
    { id:'submissions', icon:'📚', short:'Submissions', label:'📚 Submissions', desks:[
      ['resources','📚 Submissions', counts.resources] ] },
    { id:'voices', icon:'🗣', short:'Voices', label:'🗣 Voices', desks:[
      ['notify','📣 Broadcast'], ['unado','📸 UnaDO?', counts.unado], ['community','🙋 Community'] ] },
    { id:'campaign', icon:'📢', short:'Campaign', label:'📢 Campaign', desks:[
      ['cdash','📈 Dashboard'], ['clib','🎬 Library'], ['cvoices','🔗 Voices & links'], ['creports','📝 Reports'], ['crapid','⚡ Rapid response'] ] },
    { id:'ukweli', icon:'✦', short:'Ukweli', label:'✦ Ukweli', desks:[
      ['uliza','💬 Uliza desk', counts.uliza], ['fika','📍 Hebu Fika', counts.fika],
      ['radar','🚩 Trending'], ['latest','📰 Latest'], ['myths','⚡ Myths'], ['learn','📖 Learn'], ['knowledge','🌿 Quick answers'], ['mailbag','📨 Mailbag'], ['mysheng','✍️ My Sheng'], ['feedback','💬 Feedback', counts.feedback], ['usage','📈 Usage report'] ] },
  ]
  const activeGroup = GROUPS.find(g => g.desks.some(d => d[0] === view)) || GROUPS[0]
  const groupBadge = (g) => g.desks.reduce((s, d) => s + (d[2] || 0), 0)

  return (
    <div style={ bottomTabs ? { paddingBottom: 78 } : undefined }>
      <ScreenTitle accent={C.lilac} kicker="👑 Admin · members never see this" title="The control room"
        sub="Activity, usage metrics, members, the digital campaign, the Uliza answer desk, and Hebu Fika moderation."/>
      {/* Top group chips — only in the integrated (non-PWA) view. */}
      {!bottomTabs && (
        <div style={{ display:'flex', gap:6, marginBottom: activeGroup.desks.length > 1 ? 8 : 16, flexWrap:'wrap' }}>
          {GROUPS.map(g => { const b = groupBadge(g); return (
            <Chip key={g.id} active={activeGroup.id === g.id} color={C.gold}
              onClick={() => { if (activeGroup.id !== g.id) setView(g.desks[0][0]) }}>
              {g.label}{b > 0 && <Badge n={b}/>}
            </Chip>
          )})}
        </div>
      )}
      {/* Sub-desk chips for the active multi-desk section. */}
      {activeGroup.desks.length > 1 && (
        <div style={{ display:'flex', gap:6, marginBottom:16, marginTop: bottomTabs ? 4 : 0, flexWrap:'wrap' }}>
          {activeGroup.desks.map(([k, l, n]) => (
            <Chip key={k} active={view === k} color={C.lilac} onClick={()=>setView(k)}>
              {l}{n > 0 && <Badge n={n}/>}
            </Chip>
          ))}
        </div>
      )}
      {view === 'activity'  && <Activity/>}
      {view === 'metrics'   && <Metrics/>}
      {view === 'members'   && <Members/>}
      {view === 'resources' && <ResourceDesk onChange={loadCounts}/>}
      {view === 'notify'    && <Broadcast/>}
      {view === 'uliza'     && <UlizaDesk session={session} onChange={loadCounts}/>}
      {view === 'fika'      && <FikaDesk onChange={loadCounts}/>}
      {view === 'unado'     && <UnadoDesk session={session} onChange={loadCounts}/>}
      {view === 'radar'     && <RadarCurate/>}
      {view === 'myths'     && <MythsDesk/>}
      {view === 'learn'     && <LearnDesk/>}
      {view === 'knowledge' && <KnowledgeDesk/>}
      {view === 'mailbag'   && <MailbagDesk/>}
      {view === 'mysheng'   && <MyShengDesk/>}
      {view === 'latest'    && <LatestDesk/>}
      {view === 'community' && <CommunityDesk/>}
      {view === 'usage'     && <UkweliUsage/>}
      {view === 'feedback'  && <UkweliFeedback onChange={loadCounts}/>}
      {view === 'cdash'     && <CampaignDashboard/>}
      {view === 'clib'      && <CampaignLibrary session={session}/>}
      {view === 'cvoices'   && <CampaignVoices/>}
      {view === 'creports'  && <CampaignReports/>}
      {view === 'crapid'    && <CampaignRapid/>}

      {/* Fixed bottom tab bar for the standalone Admin PWA (four sections). */}
      {bottomTabs && (
        <nav style={{ position:'fixed', bottom:0, left:'50%', transform:'translateX(-50%)', width:'100%', maxWidth:520,
          background:'rgba(34,39,54,0.97)', backdropFilter:'blur(10px)', borderTop:'1px solid rgba(255,255,255,0.08)',
          boxShadow:'0 -2px 16px rgba(20,24,38,0.3)', display:'flex', justifyContent:'space-around',
          padding:'6px 0 calc(6px + env(safe-area-inset-bottom))', zIndex:40 }}>
          {GROUPS.map(g => {
            const on = activeGroup.id === g.id, b = groupBadge(g)
            return (
              <button key={g.id} onClick={() => { if (activeGroup.id !== g.id) setView(g.desks[0][0]) }}
                style={{ position:'relative', background:'none', border:'none', cursor:'pointer',
                  display:'flex', flexDirection:'column', alignItems:'center', gap:2, padding:'4px 2px', flex:1, minWidth:0 }}>
                <span style={{ fontSize:17, lineHeight:1, color: on?'#FFFFFF':'#C4C8D4', filter: on?'none':'grayscale(1) opacity(.9)' }}>{g.icon}</span>
                <span style={{ fontFamily:C.sans, fontSize:9, fontWeight: on?800:700, color: on?'#FFFFFF':'#C4C8D4', whiteSpace:'nowrap' }}>{g.short}</span>
                {b > 0 && <span style={{ position:'absolute', top:0, right:'22%', minWidth:15, height:15, lineHeight:'15px',
                  fontSize:9, fontWeight:800, color:'#241E12', background:C.gold, borderRadius:8, textAlign:'center', padding:'0 3px' }}>{b}</span>}
              </button>
            )
          })}
        </nav>
      )}
    </div>
  )
}


// ── 🚩 Curate real social posts into the Ukweli "Trending" tab ────────────────
// The free auto-feeds can't reach TikTok, so admins hand-paste post URLs here; they
// insert as radar_items (platform-tagged, embeddable) and surface in the youth app.
const CURATE_TY = [
  ['contraceptive_myth','Contraceptive myths'],
  ['fertility_abortion','Fertility & abortion fear'],
  ['anti_cse','Anti-CSE rhetoric'],
  ['faith_healing','Faith-healing claims'],
]
const CURATE_SOCIAL = ['tiktok','youtube','x','reddit','facebook','instagram']
function platformOfUrl(u) {
  u = (u || '').toLowerCase()
  if (u.includes('tiktok')) return 'tiktok'
  if (u.includes('youtube') || u.includes('youtu.be')) return 'youtube'
  if (u.includes('twitter.com') || u.includes('x.com')) return 'x'
  if (u.includes('reddit')) return 'reddit'
  if (u.includes('facebook') || u.includes('fb.watch')) return 'facebook'
  if (u.includes('instagram')) return 'instagram'
  return 'news'
}

// Guess a media type from a pasted URL (uploads set the type explicitly).
const inferMedia = (u) => {
  u = (u || '').toLowerCase()
  if (/youtube\.com|youtu\.be|vimeo\.com|tiktok\.com/.test(u)) return 'embed'
  if (/\.(jpg|jpeg|png|gif|webp|avif|svg)(\?|#|$)/.test(u)) return 'image'
  if (/\.(mp4|webm|mov|m4v)(\?|#|$)/.test(u)) return 'video'
  return 'file'
}

function RadarCurate() {
  const [url, setUrl] = usePersisted('radar.url', '')
  const [typology, setTypology] = usePersisted('radar.typology', 'contraceptive_myth')
  const [note, setNote] = usePersisted('radar.note', '')
  const [busy, setBusy] = useState(false)
  const [items, setItems] = useState([])
  const [editId, setEditId] = usePersisted('radar.editId', null)
  const [edit, setEdit] = usePersisted('radar.edit', { title:'', url:'', typology:'contraceptive_myth', snippet:'', is_disinfo:true })

  const [news, setNews] = useState([])
  const [newsFilter, setNewsFilter] = usePersisted('radar.newsFilter', 'shown')
  const load = () => {
    sb.from('radar_items').select('*').in('platform', CURATE_SOCIAL)
      .order('scanned_at', { ascending:false }).limit(30).then(({ data }) => setItems(data || []))
    sb.from('radar_items').select('id,title,source_name,typology,is_disinfo,harm_score,youth_visible,review_note,published_at,url')
      .eq('platform', 'news').or('is_disinfo.eq.true,harm_score.gte.5')
      .order('scanned_at', { ascending:false }).limit(200).then(({ data }) => setNews(data || []))
  }
  const setVisible = async (it, v) => {
    const { error } = await sb.from('radar_items').update({ youth_visible: v, review_note: v ? 'Shown by an admin' : 'Hidden by an admin' }).eq('id', it.id)
    if (error) toast(error.message, 'red'); else { toast(v ? '✓ Shown in Ukweli' : 'Hidden from Ukweli', v ? 'green' : 'gold'); load() }
  }
  useEffect(() => { load() }, [])

  const plat = platformOfUrl(url)
  const embeddable = ['tiktok','youtube','x'].includes(plat)

  const add = async () => {
    const u = url.trim()
    if (!/^https?:\/\//.test(u)) { toast('Paste a full post URL (https://…)', 'red'); return }
    setBusy(true)
    const now = new Date().toISOString()
    const { error } = await sb.from('radar_items').insert({
      source_name: 'Curated · ' + plat,
      title: note.trim() || ('Flagged ' + plat + ' post'),
      snippet: note.trim() || null,
      url: u, platform: plat, published_at: now,
      srhr_relevance: 8, harm_score: 8, sentiment: 'alarming',
      typology, is_disinfo: true, languages: ['en'], scanned_at: now,
    })
    setBusy(false)
    if (error) { toast(error.message, 'red'); return }
    toast('✓ Added to the Radar & Ukweli Trending', 'green')
    setUrl(''); setNote(''); load()
  }

  const remove = async (id) => {
    const { error } = await sb.from('radar_items').delete().eq('id', id)
    if (error) toast(error.message, 'red'); else { toast('Removed', 'gold'); load() }
  }

  const startEdit = (it) => {
    setEditId(it.id)
    setEdit({ title:cleanText(it.title), url:it.url||'', typology:it.typology||'contraceptive_myth', snippet:cleanText(it.snippet), is_disinfo: it.is_disinfo !== false })
  }
  const saveEdit = async () => {
    const u = edit.url.trim()
    if (!/^https?:\/\//.test(u)) { toast('Post URL must start with https://', 'red'); return }
    const { error } = await sb.from('radar_items').update({
      title: edit.title.trim() || ('Flagged ' + platformOfUrl(u) + ' post'),
      url: u, platform: platformOfUrl(u), typology: edit.typology,
      snippet: edit.snippet.trim() || null, is_disinfo: edit.is_disinfo,
    }).eq('id', editId)
    if (error) { toast(error.message, 'red'); return }
    toast('✓ Updated', 'green'); setEditId(null); load()
  }

  return (
    <div>
      <SectionLabel color={C.coral}>🚩 Curate a social post for Trending</SectionLabel>
      <p style={{ fontFamily:C.sans, fontSize:12.5, color:C.mut, lineHeight:1.6, margin:'0 0 12px' }}>
        Paste a TikTok, YouTube or X post that's spreading SRHR disinfo. It appears — embedded — in
        the youth app's Trending tab and on the Radar. The free auto-feeds can't reach TikTok, so this
        is how real posts get in.
      </p>
      <input value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://www.tiktok.com/@user/video/…" style={inputStyle}/>
      <div style={{ display:'flex', gap:8, flexWrap:'wrap', alignItems:'center', margin:'10px 0' }}>
        <select value={typology} onChange={e=>setTypology(e.target.value)} style={{ ...inputStyle, width:'auto', flex:'1 1 220px' }}>
          {CURATE_TY.map(([k,l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        {url && <span style={{ fontFamily:C.sans, fontSize:11, fontWeight:700, color: embeddable ? C.teal : C.gold }}>
          {embeddable ? '● embeds as ' + plat : '● ' + plat + ' — link only'}
        </span>}
      </div>
      <input value={note} onChange={e=>setNote(e.target.value)} placeholder="Short description of the claim (optional)" style={inputStyle}/>
      <div style={{ marginTop:10 }}>
        <Btn color={C.coral} onClick={add} disabled={busy || !url.trim()}>{busy ? 'Adding…' : '🚩 Add to Trending'}</Btn>
      </div>

      <div style={{ marginTop:20 }}>
        <SectionLabel color={C.gold}>Curated &amp; social items ({items.length})</SectionLabel>
      </div>
      {items.length === 0 && <p style={{ fontFamily:C.sans, fontSize:12.5, color:C.mut, fontStyle:'italic' }}>Nothing yet — paste a post above.</p>}
      {items.map(it => editId === it.id ? (
        <div key={it.id} style={{ background:C.card, border:`1px solid ${C.gold}`, borderRadius:10, padding:'12px', marginBottom:8 }}>
          <input value={edit.title} onChange={e=>setEdit({ ...edit, title:e.target.value })} placeholder="Title / claim" style={inputStyle}/>
          <input value={edit.url} onChange={e=>setEdit({ ...edit, url:e.target.value })} placeholder="Post URL" style={{ ...inputStyle, marginTop:8 }}/>
          <input value={edit.snippet} onChange={e=>setEdit({ ...edit, snippet:e.target.value })} placeholder="Description (optional)" style={{ ...inputStyle, marginTop:8 }}/>
          <div style={{ display:'flex', gap:8, flexWrap:'wrap', alignItems:'center', margin:'8px 0' }}>
            <select value={edit.typology} onChange={e=>setEdit({ ...edit, typology:e.target.value })} style={{ ...inputStyle, width:'auto', flex:'1 1 200px' }}>
              {CURATE_TY.map(([k,l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            <label style={{ fontFamily:C.sans, fontSize:12, fontWeight:700, color:C.txt, display:'flex', alignItems:'center', gap:6 }}>
              <input type="checkbox" checked={edit.is_disinfo} onChange={e=>setEdit({ ...edit, is_disinfo:e.target.checked })}/> flag as disinfo
            </label>
          </div>
          <div style={{ display:'flex', gap:8 }}>
            <Btn small color={C.teal} onClick={saveEdit}>Save</Btn>
            <Btn small ghost color={C.mut} onClick={()=>setEditId(null)}>Cancel</Btn>
          </div>
        </div>
      ) : (
        <div key={it.id} style={{ display:'flex', gap:10, alignItems:'flex-start', justifyContent:'space-between',
          background:C.card, border:`1px solid ${C.line}`, borderRadius:10, padding:'10px 12px', marginBottom:8 }}>
          <div style={{ minWidth:0 }}>
            <div style={{ fontFamily:C.sans, fontSize:10, fontWeight:800, color:C.coral, textTransform:'uppercase', letterSpacing:'.04em' }}>{it.platform} · {it.typology}{it.is_disinfo ? '' : ' · not flagged'}</div>
            <div style={{ fontFamily:C.sans, fontSize:13, color:C.txt, fontWeight:600, overflowWrap:'anywhere', margin:'2px 0' }}>{cleanText(it.title)}</div>
            <a href={it.url} target="_blank" rel="noopener noreferrer" style={{ fontFamily:C.sans, fontSize:10.5, color:C.mut, overflowWrap:'anywhere' }}>{it.url}</a>
          </div>
          <div style={{ display:'flex', flexDirection:'column', gap:6, flexShrink:0 }}>
            <Btn small ghost color={C.gold} onClick={()=>startEdit(it)}>Edit</Btn>
            <Btn small ghost color={C.coral} onClick={()=>remove(it.id)}>Remove</Btn>
          </div>
        </div>
      ))}

      <div style={{ marginTop:22 }}>
        <SectionLabel color={C.sky}>📰 News items the scanner found — shown to young people?</SectionLabel>
        <p style={{ fontFamily:C.sans, fontSize:11, color:C.mut, margin:'-4px 0 10px', lineHeight:1.55 }}>
          Only show genuine misleading claims that young Kenyans are likely to meet now. Hide regulator warnings, fact-checks,
          duplicates, old stories and other countries’ debates. The hub’s Radar still keeps everything.
        </p>
        <div style={{ display:'flex', gap:6, marginBottom:10 }}>
          {[['shown','Shown'],['hidden','Hidden']].map(([k,l]) => <Chip key={k} active={newsFilter===k} color={C.sky} onClick={()=>setNewsFilter(k)}>{l} ({news.filter(n => (n.youth_visible !== false) === (k==='shown')).length})</Chip>)}
        </div>
        {news.filter(n => (n.youth_visible !== false) === (newsFilter === 'shown')).map(n => (
          <div key={n.id} style={{ display:'flex', gap:10, justifyContent:'space-between', alignItems:'flex-start', background:C.card,
            border:`1px solid ${C.line}`, borderRadius:10, padding:'9px 12px', marginBottom:6 }}>
            <div style={{ minWidth:0 }}>
              <div style={{ fontFamily:C.sans, fontSize:12.5, color:C.txt, fontWeight:700, overflowWrap:'anywhere' }}>{cleanText(n.title)}</div>
              <div style={{ fontFamily:C.sans, fontSize:10.5, color:C.mut, marginTop:2 }}>
                {n.typology} · harm {n.harm_score}{n.published_at ? ' · ' + new Date(n.published_at).getFullYear() : ''}{n.review_note ? ' · ' + n.review_note : ''}
              </div>
            </div>
            <Btn small ghost color={n.youth_visible !== false ? C.coral : C.mint} onClick={()=>setVisible(n, n.youth_visible === false)}>
              {n.youth_visible !== false ? 'Hide' : 'Show'}
            </Btn>
          </div>
        ))}
      </div>
    </div>
  )
}



// ── Auto-feed review queue (Dec 2026) ─────────────────────────────────────────
// The ukweli-feed function drafts myth cards and Catch the Latest entries from the
// Radar, in EN/SW/Sheng, saved hidden with auto_status='pending'. Nothing reaches
// young people until an admin approves the whole group here.
const LANG_NAME = { en:'English', sw:'Kiswahili', sheng:'Sheng' }
function AutoDrafts({ rows, table, fields, onEdit, reload, approvePatch, groupExtra, rejectPatch }) {
  const [busy, setBusy] = useState(null)
  const groups = {}
  rows.forEach(r => { (groups[r.group_key] = groups[r.group_key] || []).push(r) })
  const keys = Object.keys(groups)
  if (!keys.length) return null
  const order = { en:0, sw:1, sheng:2 }
  const act = async (gk, approve) => {
    setBusy(gk)
    // Only the waiting rows of the group are touched: a translation draft shares its
    // group with a card that is already live, and rejecting it must not hide that card.
    const q = approve
      ? sb.from(table).update({ active:true, auto_status:'approved', ...(approvePatch ? approvePatch() : {}) }).eq('group_key', gk).eq('auto_status', 'pending')
      : rejectPatch   // keep a record so the scanner doesn't bring it back
        ? sb.from(table).update({ active:false, ...rejectPatch }).eq('group_key', gk).eq('auto_status', 'pending')
        : sb.from(table).delete().eq('group_key', gk).eq('auto_status', 'pending')
    const { error } = await q
    setBusy(null)
    if (error) toast(error.message, 'red')
    else { toast(approve ? '✓ Approved — now live in all three languages' : 'Draft rejected', approve ? 'green' : 'gold'); reload() }
  }
  return (
    <div style={{ marginBottom:18 }}>
      <SectionLabel color={C.lilac}>✨ Waiting for review ({keys.length})</SectionLabel>
      <p style={{ fontFamily:C.sans, fontSize:11.5, color:C.mut, margin:'0 0 10px', lineHeight:1.6 }}>
        Drafted automatically from the Radar. Check every fact against the sources and have someone read the Sheng before approving.
        Approving puts all three languages live; Edit fixes one language at a time.
      </p>
      {keys.map(gk => {
        const list = groups[gk].sort((a, b) => (order[a.language] ?? 9) - (order[b.language] ?? 9))
        const head = list[0]
        const srcs = Array.isArray(head.auto_source) ? head.auto_source : []
        return (
          <div key={gk} style={{ background:C.card, border:`1px solid ${C.lilac}`, borderRadius:12, padding:12, marginBottom:10 }}>
            {head.auto_note && <p style={{ fontFamily:C.sans, fontSize:11.5, color:C.lilac, margin:'0 0 8px', lineHeight:1.5 }}>{head.auto_note}</p>}
            {list.map(r => (
              <details key={r.id} open={r.language === 'en'} style={{ marginBottom:6 }}>
                <summary style={{ fontFamily:C.sans, fontSize:12, fontWeight:800, color:C.txt, cursor:'pointer' }}>
                  {LANG_NAME[r.language] || r.language} <Btn small ghost color={C.gold} onClick={(e)=>{ e.preventDefault(); onEdit(r) }}>Edit</Btn>
                </summary>
                {fields.map(([k, label]) => r[k] ? (
                  <p key={k} style={{ fontFamily:C.sans, fontSize:12.5, color:C.txt, margin:'6px 0 0', lineHeight:1.55, overflowWrap:'anywhere' }}>
                    <span style={{ color:C.mut, fontWeight:700 }}>{label}: </span>{r[k]}
                  </p>) : null)}
              </details>
            ))}
            {head.media_url && <p style={{ fontFamily:C.sans, fontSize:12, margin:'8px 0 0' }}>
              <a href={head.media_url} target="_blank" rel="noreferrer" style={{ color:C.sky, fontWeight:700 }}>▶ Watch the video</a></p>}
            {groupExtra && groupExtra(gk, list)}
            {srcs.length > 0 && <div style={{ fontFamily:C.sans, fontSize:11, color:C.mut, margin:'8px 0', lineHeight:1.6 }}>
              {srcs.map((s, i) => <div key={i}>{s.evidence ? '📚 ' : '📡 '}<a href={s.url} target="_blank" rel="noreferrer" style={{ color:C.sky }}>{s.title || s.url}</a></div>)}
            </div>}
            <div style={{ display:'flex', gap:6, flexWrap:'wrap' }}>
              <Btn small color={C.mint} disabled={busy===gk} onClick={()=>act(gk, true)}>✓ Approve & publish</Btn>
              <Btn small ghost color={C.coral} disabled={busy===gk} onClick={()=>act(gk, false)}>Reject</Btn>
            </div>
          </div>
        )
      })}
    </div>
  )
}

// ── ⚡ Myths authoring desk — CRUD the ukweli_cards the youth app shows, with media ─
const MYTH_LANGS = [['en','English'],['sw','Kiswahili'],['sheng','Sheng']]
const EMPTY_MYTH = { claim:'', why_it_feels_true:'', truth:'', what_to_do:'', language:'en', sort_order:0, active:true, media_url:null, media_type:null }

function MythsDesk() {
  const [cards, setCards] = useState([])
  const [form, setForm] = usePersisted('myths.form', EMPTY_MYTH)
  const [editId, setEditId] = usePersisted('myths.editId', null)
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [lang, setLang] = usePersisted('myths.lang', 'en')

  const load = () => sb.from('ukweli_cards').select('*').order('language').order('sort_order').then(({ data }) => setCards(data || []))
  useEffect(() => { load() }, [])

  const upFile = async (file) => {
    if (!file) return
    setUploading(true)
    const ext = (file.name.split('.').pop() || 'bin').toLowerCase()
    const path = `myths/${Date.now()}-${Math.random().toString(36).slice(2,8)}.${ext}`
    const { error } = await sb.storage.from('ukweli-media').upload(path, file, { contentType:file.type, upsert:false })
    if (error) { setUploading(false); toast(error.message, 'red'); return }
    const url = sb.storage.from('ukweli-media').getPublicUrl(path).data.publicUrl
    const type = file.type.startsWith('image') ? 'image' : file.type.startsWith('video') ? 'video' : 'file'
    setForm(f => ({ ...f, media_url:url, media_type:type }))
    setUploading(false); toast('✓ Media uploaded', 'green')
  }

  const save = async () => {
    if (!form.claim.trim() || !form.truth.trim()) { toast('Claim and Truth are required', 'red'); return }
    setBusy(true)
    const payload = {
      claim:form.claim.trim(), why_it_feels_true:form.why_it_feels_true.trim() || null, truth:form.truth.trim(),
      what_to_do:form.what_to_do.trim() || null, language:form.language, sort_order:Number(form.sort_order) || 0,
      active:form.active, media_url:form.media_url, media_type:form.media_type,
    }
    let error
    if (editId) ({ error } = await sb.from('ukweli_cards').update(payload).eq('id', editId))
    else ({ error } = await sb.from('ukweli_cards').insert(payload))
    setBusy(false)
    if (error) { toast(error.message, 'red'); return }
    toast(editId ? '✓ Updated' : '✓ Card added', 'green'); setForm(EMPTY_MYTH); setEditId(null); load()
  }

  const editCard = (c) => {
    setEditId(c.id)
    setForm({ claim:c.claim||'', why_it_feels_true:c.why_it_feels_true||'', truth:c.truth||'', what_to_do:c.what_to_do||'',
      language:c.language||'en', sort_order:c.sort_order||0, active:c.active!==false, media_url:c.media_url||null, media_type:c.media_type||null })
    window.scrollTo({ top:0, behavior:'smooth' })
  }
  const reset = () => { setEditId(null); setForm(EMPTY_MYTH) }
  const del = async (id) => { const { error } = await sb.from('ukweli_cards').delete().eq('id', id); if (error) toast(error.message, 'red'); else { toast('Deleted', 'gold'); if (editId===id) reset(); load() } }

  const pendingCards = cards.filter(c => c.auto_status === 'pending')
  const shown = cards.filter(c => c.language === lang && c.auto_status !== 'pending')
  // Approved drafts go to the top of the Myths tab.
  const topOrder = () => ({ sort_order: Math.min(0, ...cards.filter(c => c.active).map(c => Number(c.sort_order) || 0)) - 1 })

  return (
    <div>
      <SectionLabel color={C.gold}>⚡ Myths — author the youth myth-buster cards</SectionLabel>
      <p style={{ fontFamily:C.sans, fontSize:12.5, color:C.mut, lineHeight:1.6, margin:'0 0 14px' }}>
        These are the cards young people tap in the Ukweli “Myths” tab. Add an image, video or file to make them land.
      </p>

      <AutoDrafts rows={pendingCards} table="ukweli_cards" reload={load} approvePatch={topOrder} onEdit={editCard}
        fields={[['claim','Myth'],['why_it_feels_true','Why it feels true'],['truth','Truth'],['what_to_do','What to do']]}/>

      <div style={{ background:C.card, border:`1px solid ${editId?C.gold:C.line}`, borderRadius:12, padding:14, marginBottom:18 }}>
        <input value={form.claim} onChange={e=>setForm({ ...form, claim:e.target.value })} placeholder="The myth, in people's words *" style={inputStyle}/>
        <textarea value={form.why_it_feels_true} onChange={e=>setForm({ ...form, why_it_feels_true:e.target.value })} placeholder="Why it feels true (optional)" style={{ ...inputStyle, minHeight:52, marginTop:8 }}/>
        <textarea value={form.truth} onChange={e=>setForm({ ...form, truth:e.target.value })} placeholder="The truth *" style={{ ...inputStyle, minHeight:64, marginTop:8 }}/>
        <textarea value={form.what_to_do} onChange={e=>setForm({ ...form, what_to_do:e.target.value })} placeholder="What to do (optional)" style={{ ...inputStyle, minHeight:52, marginTop:8 }}/>
        <div style={{ display:'flex', gap:8, flexWrap:'wrap', alignItems:'center', margin:'10px 0' }}>
          <select value={form.language} onChange={e=>setForm({ ...form, language:e.target.value })} style={{ ...inputStyle, width:'auto' }}>
            {MYTH_LANGS.map(([k,l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <input type="number" value={form.sort_order} onChange={e=>setForm({ ...form, sort_order:e.target.value })} placeholder="Order" style={{ ...inputStyle, width:88 }}/>
          <label style={{ fontFamily:C.sans, fontSize:12, fontWeight:700, color:C.txt, display:'flex', alignItems:'center', gap:6 }}>
            <input type="checkbox" checked={form.active} onChange={e=>setForm({ ...form, active:e.target.checked })}/> live
          </label>
        </div>
        <div style={{ display:'flex', gap:10, alignItems:'center', flexWrap:'wrap' }}>
          <label className="uk-press" style={{ fontFamily:C.sans, fontSize:12.5, fontWeight:700, color:C.sky, cursor:'pointer', border:`1px dashed ${C.line}`, borderRadius:10, padding:'8px 12px' }}>
            {uploading ? 'Uploading…' : (form.media_url ? '↻ Replace media' : '＋ Image / video / file')}
            <input type="file" accept="image/*,video/*,.pdf,.doc,.docx" style={{ display:'none' }} onChange={e=>upFile(e.target.files?.[0])}/>
          </label>
          {form.media_url && <span style={{ fontFamily:C.sans, fontSize:11, color:C.teal }}>● {form.media_type} attached
            <button onClick={()=>setForm({ ...form, media_url:null, media_type:null })} style={{ marginLeft:6, background:'none', border:'none', color:C.coral, cursor:'pointer', fontWeight:700 }}>remove</button>
          </span>}
        </div>
        <input value={form.media_url || ''} onChange={e=>{ const u=e.target.value; setForm(f=>({ ...f, media_url:u||null, media_type:u ? (f.media_type || inferMedia(u)) : null })) }} placeholder="…or paste a media URL (image, mp4, YouTube)" style={{ ...inputStyle, marginTop:8 }}/>
        {form.media_url && <select value={form.media_type || 'image'} onChange={e=>setForm({ ...form, media_type:e.target.value })} style={{ ...inputStyle, width:'auto', marginTop:8 }}>
          <option value="image">image</option><option value="video">video (mp4)</option><option value="embed">embed (YouTube…)</option><option value="file">file / link</option>
        </select>}
        {form.media_url && form.media_type==='image' && <img src={form.media_url} alt="" style={{ marginTop:10, maxWidth:'100%', maxHeight:170, borderRadius:8, display:'block' }}/>}
        <div style={{ display:'flex', gap:8, marginTop:12 }}>
          <Btn color={C.gold} onClick={save} disabled={busy || !form.claim.trim() || !form.truth.trim()}>{busy ? 'Saving…' : (editId ? 'Save changes' : '＋ Add card')}</Btn>
          {editId && <Btn ghost color={C.mut} onClick={reset}>Cancel</Btn>}
        </div>
      </div>

      <div style={{ display:'flex', gap:6, marginBottom:12 }}>
        {MYTH_LANGS.map(([k,l]) => <Chip key={k} active={lang===k} onClick={()=>setLang(k)} color={C.gold}>{l}</Chip>)}
      </div>
      {shown.length === 0 && <p style={{ fontFamily:C.sans, fontSize:12.5, color:C.mut, fontStyle:'italic' }}>No cards in this language yet.</p>}
      {shown.map(c => (
        <div key={c.id} style={{ display:'flex', gap:10, justifyContent:'space-between', alignItems:'flex-start',
          background:C.card, border:`1px solid ${C.line}`, borderRadius:10, padding:'10px 12px', marginBottom:8, opacity:c.active?1:0.5 }}>
          <div style={{ minWidth:0 }}>
            <div style={{ fontFamily:C.sans, fontSize:13, color:C.txt, fontWeight:700, overflowWrap:'anywhere' }}>“{c.claim}”</div>
            <div style={{ fontFamily:C.sans, fontSize:11, color:C.mut, marginTop:2 }}>#{c.sort_order}{c.media_url ? ' · ' + (c.media_type || 'media') : ''}{c.active ? '' : ' · hidden'}</div>
          </div>
          <div style={{ display:'flex', flexDirection:'column', gap:6, flexShrink:0 }}>
            <Btn small ghost color={C.gold} onClick={()=>editCard(c)}>Edit</Btn>
            <Btn small ghost color={C.coral} onClick={()=>del(c.id)}>Delete</Btn>
          </div>
        </div>
      ))}
    </div>
  )
}


// ── 📖 Learn authoring desk — DB-backed Learn topics (with media) ─────────────
const EMPTY_LEARN = { title:'', intro:'', pointsText:'', color:'#3FE0A0', emoji:'📖', language:'en', sort_order:0, active:true, media_url:null, media_type:null, topic:'' }
// Learn themes a card or video can sit inside ('' = its own card).
const LEARN_TOPICS = [['','Own card (no theme)'],['contraception','Contraception'],['consent','Relationships & consent'],['hiv','HIV & STIs'],['rights','Your rights'],['gbv','Violence & abuse (GBV)'],['body','Body & puberty'],['mental','Mental health']]
const parsePoints = (txt) => (txt || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => { const i = l.indexOf('::'); return i >= 0 ? [l.slice(0,i).trim(), l.slice(i+2).trim()] : ['', l] })
const pointsToText = (pts) => (Array.isArray(pts) ? pts : []).map(p => (p[0] ? p[0] + ' :: ' : '') + (p[1] || '')).join('\n')

function LearnDesk() {
  const [rows, setRows] = useState([])
  const [form, setForm] = usePersisted('learn.form', EMPTY_LEARN)
  const [editId, setEditId] = usePersisted('learn.editId', null)
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [lang, setLang] = usePersisted('learn.lang', 'en')

  const load = () => sb.from('ukweli_learn').select('*').order('language').order('sort_order').then(({ data }) => setRows(data || []))
  useEffect(() => { load() }, [])

  const upFile = async (file) => {
    if (!file) return
    setUploading(true)
    const ext = (file.name.split('.').pop() || 'bin').toLowerCase()
    const path = `learn/${Date.now()}-${Math.random().toString(36).slice(2,8)}.${ext}`
    const { error } = await sb.storage.from('ukweli-media').upload(path, file, { contentType:file.type, upsert:false })
    if (error) { setUploading(false); toast(error.message, 'red'); return }
    const url = sb.storage.from('ukweli-media').getPublicUrl(path).data.publicUrl
    const type = file.type.startsWith('image') ? 'image' : file.type.startsWith('video') ? 'video' : 'file'
    setForm(f => ({ ...f, media_url:url, media_type:type }))
    setUploading(false); toast('✓ Media uploaded', 'green')
  }

  const save = async () => {
    if (!form.title.trim()) { toast('Title is required', 'red'); return }
    setBusy(true)
    const payload = {
      title:form.title.trim(), intro:form.intro.trim() || null, points:parsePoints(form.pointsText),
      color:form.color || '#3FE0A0', emoji:form.emoji || '📖', language:form.language, sort_order:Number(form.sort_order) || 0,
      active:form.active, media_url:form.media_url, media_type:form.media_type, topic:form.topic || null,
    }
    let error
    if (editId) ({ error } = await sb.from('ukweli_learn').update(payload).eq('id', editId))
    else ({ error } = await sb.from('ukweli_learn').insert(payload))
    setBusy(false)
    if (error) { toast(error.message, 'red'); return }
    toast(editId ? '✓ Updated' : '✓ Topic added', 'green'); setForm(EMPTY_LEARN); setEditId(null); load()
  }
  const editRow = (r) => {
    setEditId(r.id)
    setForm({ title:r.title||'', intro:r.intro||'', pointsText:pointsToText(r.points), color:r.color||'#3FE0A0', emoji:r.emoji||'📖',
      language:r.language||'en', sort_order:r.sort_order||0, active:r.active!==false, media_url:r.media_url||null, media_type:r.media_type||null, topic:r.topic||'' })
    window.scrollTo({ top:0, behavior:'smooth' })
  }
  const reset = () => { setEditId(null); setForm(EMPTY_LEARN) }
  const del = async (id) => { const { error } = await sb.from('ukweli_learn').delete().eq('id', id); if (error) toast(error.message, 'red'); else { toast('Deleted', 'gold'); if (editId===id) reset(); load() } }

  const shown = rows.filter(r => r.language === lang && r.auto_status !== 'pending' && r.auto_status !== 'skipped')
  const setGroupTopic = async (gk, topic) => {
    const { error } = await sb.from('ukweli_learn').update({ topic: topic || null }).eq('group_key', gk)
    if (error) toast(error.message, 'red'); else { toast('Theme updated', 'green'); load() }
  }

  return (
    <div>
      <SectionLabel color={C.gold}>📖 Learn — author explainer topics (with media)</SectionLabel>
      <p style={{ fontFamily:C.sans, fontSize:12.5, color:C.mut, lineHeight:1.6, margin:'0 0 14px' }}>
        These appear in the Ukweli “Learn” tab alongside the built-in topics. Points: one per line as <b>Head :: Body</b>.
      </p>

      <AutoDrafts rows={rows.filter(r => r.auto_status === 'pending')} table="ukweli_learn" reload={load} onEdit={editRow}
        rejectPatch={{ auto_status:'skipped', auto_note:'Rejected by an admin' }}
        fields={[['title','Title'],['intro','Intro']]}
        groupExtra={(gk, list) => (
          <label style={{ fontFamily:C.sans, fontSize:11.5, color:C.mut, display:'flex', gap:8, alignItems:'center', margin:'8px 0 0' }}>
            Theme in Learn:
            <select value={list[0].topic || ''} onChange={e=>setGroupTopic(gk, e.target.value)} style={{ ...inputStyle, width:'auto', padding:'4px 8px' }}>
              {LEARN_TOPICS.map(([k,l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
        )}/>

      <div style={{ background:C.card, border:`1px solid ${editId?C.gold:C.line}`, borderRadius:12, padding:14, marginBottom:18 }}>
        <div style={{ display:'flex', gap:8, alignItems:'center', marginBottom:8 }}>
          <input value={form.emoji} onChange={e=>setForm({ ...form, emoji:e.target.value })} placeholder="📖" style={{ ...inputStyle, width:56, textAlign:'center' }}/>
          <input value={form.title} onChange={e=>setForm({ ...form, title:e.target.value })} placeholder="Topic title *" style={inputStyle}/>
        </div>
        <textarea value={form.intro} onChange={e=>setForm({ ...form, intro:e.target.value })} placeholder="Short intro" style={{ ...inputStyle, minHeight:48 }}/>
        <textarea value={form.pointsText} onChange={e=>setForm({ ...form, pointsText:e.target.value })} placeholder={"Points — one per line:\nCondoms :: The only method that also protects against HIV…"} style={{ ...inputStyle, minHeight:96, marginTop:8, fontFamily:'monospace', fontSize:12.5 }}/>
        <div style={{ display:'flex', gap:8, flexWrap:'wrap', alignItems:'center', margin:'10px 0' }}>
          <select value={form.language} onChange={e=>setForm({ ...form, language:e.target.value })} style={{ ...inputStyle, width:'auto' }}>
            {MYTH_LANGS.map(([k,l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <select value={form.topic || ''} onChange={e=>setForm({ ...form, topic:e.target.value })} style={{ ...inputStyle, width:'auto' }} title="Learn theme">
            {LEARN_TOPICS.map(([k,l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <input value={form.color} onChange={e=>setForm({ ...form, color:e.target.value })} placeholder="#3FE0A0" style={{ ...inputStyle, width:110 }}/>
          <input type="number" value={form.sort_order} onChange={e=>setForm({ ...form, sort_order:e.target.value })} placeholder="Order" style={{ ...inputStyle, width:88 }}/>
          <label style={{ fontFamily:C.sans, fontSize:12, fontWeight:700, color:C.txt, display:'flex', alignItems:'center', gap:6 }}>
            <input type="checkbox" checked={form.active} onChange={e=>setForm({ ...form, active:e.target.checked })}/> live
          </label>
        </div>
        <div style={{ display:'flex', gap:10, alignItems:'center', flexWrap:'wrap' }}>
          <label className="uk-press" style={{ fontFamily:C.sans, fontSize:12.5, fontWeight:700, color:C.sky, cursor:'pointer', border:`1px dashed ${C.line}`, borderRadius:10, padding:'8px 12px' }}>
            {uploading ? 'Uploading…' : (form.media_url ? '↻ Replace media' : '＋ Image / video / file')}
            <input type="file" accept="image/*,video/*,.pdf,.doc,.docx" style={{ display:'none' }} onChange={e=>upFile(e.target.files?.[0])}/>
          </label>
          {form.media_url && <span style={{ fontFamily:C.sans, fontSize:11, color:C.teal }}>● {form.media_type} attached
            <button onClick={()=>setForm({ ...form, media_url:null, media_type:null })} style={{ marginLeft:6, background:'none', border:'none', color:C.coral, cursor:'pointer', fontWeight:700 }}>remove</button>
          </span>}
        </div>
        <input value={form.media_url || ''} onChange={e=>{ const u=e.target.value; setForm(f=>({ ...f, media_url:u||null, media_type:u ? (f.media_type || inferMedia(u)) : null })) }} placeholder="…or paste a media URL (image, mp4, YouTube)" style={{ ...inputStyle, marginTop:8 }}/>
        {form.media_url && <select value={form.media_type || 'image'} onChange={e=>setForm({ ...form, media_type:e.target.value })} style={{ ...inputStyle, width:'auto', marginTop:8 }}>
          <option value="image">image</option><option value="video">video (mp4)</option><option value="embed">embed (YouTube…)</option><option value="file">file / link</option>
        </select>}
        {form.media_url && form.media_type==='image' && <img src={form.media_url} alt="" style={{ marginTop:10, maxWidth:'100%', maxHeight:170, borderRadius:8, display:'block' }}/>}
        <div style={{ display:'flex', gap:8, marginTop:12 }}>
          <Btn color={C.gold} onClick={save} disabled={busy || !form.title.trim()}>{busy ? 'Saving…' : (editId ? 'Save changes' : '＋ Add topic')}</Btn>
          {editId && <Btn ghost color={C.mut} onClick={reset}>Cancel</Btn>}
        </div>
      </div>

      <div style={{ display:'flex', gap:6, marginBottom:12 }}>
        {MYTH_LANGS.map(([k,l]) => <Chip key={k} active={lang===k} onClick={()=>setLang(k)} color={C.gold}>{l}</Chip>)}
      </div>
      {shown.length === 0 && <p style={{ fontFamily:C.sans, fontSize:12.5, color:C.mut, fontStyle:'italic' }}>No custom topics in this language yet (built-in topics still show in the app).</p>}
      {shown.map(r => (
        <div key={r.id} style={{ display:'flex', gap:10, justifyContent:'space-between', alignItems:'flex-start',
          background:C.card, border:`1px solid ${C.line}`, borderRadius:10, padding:'10px 12px', marginBottom:8, opacity:r.active?1:0.5 }}>
          <div style={{ minWidth:0 }}>
            <div style={{ fontFamily:C.sans, fontSize:13, color:C.txt, fontWeight:700, overflowWrap:'anywhere' }}>{r.emoji} {r.title}</div>
            <div style={{ fontFamily:C.sans, fontSize:11, color:C.mut, marginTop:2 }}>#{r.sort_order} · {(r.points||[]).length} point{(r.points||[]).length===1?'':'s'}{r.media_url ? ' · ' + (r.media_type || 'media') : ''}{r.active ? '' : ' · hidden'}</div>
          </div>
          <div style={{ display:'flex', flexDirection:'column', gap:6, flexShrink:0 }}>
            <Btn small ghost color={C.gold} onClick={()=>editRow(r)}>Edit</Btn>
            <Btn small ghost color={C.coral} onClick={()=>del(r.id)}>Delete</Btn>
          </div>
        </div>
      ))}
    </div>
  )
}


// ── 🙋 Community — moderate youth-submitted myths/media before they go live ────
function CommunityDesk() {
  const [rows, setRows] = useState([])
  const [filter, setFilter] = usePersisted('community.filter', 'pending')

  const load = () => sb.from('ukweli_submissions').select('*').order('created_at', { ascending:false }).limit(80).then(({ data }) => setRows(data || []))
  useEffect(() => { load() }, [])

  const setStatus = async (id, status) => {
    const { error } = await sb.from('ukweli_submissions').update({ status }).eq('id', id)
    if (error) toast(error.message, 'red'); else { toast(status==='approved' ? '✓ Approved — live in Ukweli' : 'Rejected', status==='approved' ? 'green' : 'gold'); load() }
  }
  const del = async (id) => { const { error } = await sb.from('ukweli_submissions').delete().eq('id', id); if (error) toast(error.message, 'red'); else { toast('Deleted', 'gold'); load() } }

  const shown = rows.filter(r => filter === 'all' || r.status === filter)
  const pend = rows.filter(r => r.status === 'pending').length

  return (
    <div>
      <SectionLabel color={C.gold}>🙋 Community submissions {pend > 0 ? `· ${pend} pending` : ''}</SectionLabel>
      <p style={{ fontFamily:C.sans, fontSize:12.5, color:C.mut, lineHeight:1.6, margin:'0 0 12px' }}>
        Myths young people share from the app (with photo/video). Approve to show them in Ukweli’s “Heard on the street”; reject to hide.
      </p>
      <div style={{ display:'flex', gap:6, marginBottom:12 }}>
        {[['pending','Pending'],['approved','Approved'],['rejected','Rejected'],['all','All']].map(([k,l]) =>
          <Chip key={k} active={filter===k} onClick={()=>setFilter(k)} color={C.gold}>{l}</Chip>)}
      </div>
      {shown.length === 0 && <p style={{ fontFamily:C.sans, fontSize:12.5, color:C.mut, fontStyle:'italic' }}>Nothing here.</p>}
      {shown.map(s => (
        <div key={s.id} style={{ background:C.card, border:`1px solid ${C.line}`, borderRadius:10, padding:'12px', marginBottom:10 }}>
          <div style={{ fontFamily:C.sans, fontSize:10, fontWeight:800, textTransform:'uppercase', letterSpacing:'.04em',
            color: s.status==='approved'?C.teal : s.status==='rejected'?C.coral : C.gold, marginBottom:5 }}>{s.status} · {s.language} · {timeAgo(s.created_at)}</div>
          <div style={{ fontFamily:C.sans, fontSize:14, color:C.txt, fontWeight:600, overflowWrap:'anywhere', marginBottom:8 }}>“{s.caption}”</div>
          {s.media_url && s.media_type==='image' && <img src={s.media_url} alt="" style={{ maxWidth:'100%', maxHeight:200, borderRadius:8, display:'block', marginBottom:8 }}/>}
          {s.media_url && s.media_type==='video' && <video src={s.media_url} controls preload="metadata" style={{ maxWidth:'100%', maxHeight:220, borderRadius:8, display:'block', marginBottom:8, background:'#000' }}/>}
          {s.media_url && s.media_type==='embed' && <a href={s.media_url} target="_blank" rel="noopener noreferrer" style={{ fontFamily:C.sans, fontSize:12, color:C.sky, display:'inline-block', marginBottom:8 }}>▶ {s.media_url}</a>}
          {s.media_url && s.media_type==='file' && <a href={s.media_url} target="_blank" rel="noopener noreferrer" style={{ fontFamily:C.sans, fontSize:12, color:C.sky, display:'inline-block', marginBottom:8 }}>📎 {s.media_url}</a>}
          <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
            {s.status !== 'approved' && <Btn small color={C.teal} onClick={()=>setStatus(s.id, 'approved')}>Approve</Btn>}
            {s.status !== 'rejected' && <Btn small ghost color={C.gold} onClick={()=>setStatus(s.id, 'rejected')}>Reject</Btn>}
            <Btn small ghost color={C.coral} onClick={()=>del(s.id)}>Delete</Btn>
          </div>
        </div>
      ))}
    </div>
  )
}

// Small pending-count badge for the desk chips
function Badge({ n }) {
  return <span style={{ marginLeft:6, fontFamily:C.sans, fontSize:9.5, fontWeight:800, color:'#fff',
    background:C.coral, borderRadius:9, padding:'1px 6px', lineHeight:1.5 }}>{n}</span>
}

// ── 📣 Broadcast a push notification to members who opted in ──────────────────
function Broadcast() {
  const [title, setTitle] = usePersisted('broadcast.title', '📣 ImaarishaSRHR')
  const [body, setBody] = usePersisted('broadcast.body', '')
  const [busy, setBusy] = useState(false)
  const send = async () => {
    if (!body.trim()) { toast('Write a short message first.', 'red'); return }
    if (!confirm('Send this notification to every member who has notifications on?')) return
    setBusy(true)
    const { data, error } = await sb.functions.invoke('send-push', {
      body: { title: title.trim() || 'ImaarishaSRHR', body: body.trim(), url: '/#pulse', group: 'hub_members' },
    })
    setBusy(false)
    if (error) { toast(error.message, 'red'); return }
    toast(`✓ Sent to ${data?.sent ?? 0} device(s)`, 'green'); setBody('')
  }
  return (
    <div>
      <p style={{ fontFamily:C.sans, fontSize:11.5, color:C.mut, margin:'0 0 14px', lineHeight:1.6 }}>
        Send a push notification to members who turned on 🔔 notifications. New events already notify automatically —
        use this for Pulse announcements, alerts or reminders. Keep it short; it lands on their lock screen.
      </p>
      <input style={inputStyle} value={title} onChange={e=>setTitle(e.target.value)} placeholder="Title" maxLength={60}/>
      <textarea style={{ ...inputStyle, minHeight:90 }} value={body} onChange={e=>setBody(e.target.value)}
        placeholder="Message — e.g. “New disinformation alert on the Radar. Tap to review.”" maxLength={180}/>
      <Btn color={C.lilac} onClick={send} disabled={busy || !body.trim()}>{busy ? 'Sending…' : '📣 Send to members'}</Btn>
    </div>
  )
}

// ── Full activity log with filters — who posted/uploaded/did what ────────────
function Activity() {
  const [rows, setRows] = useState([])
  const [filter, setFilter] = usePersisted('activity.filter', 'all')
  useEffect(() => {
    sb.from('activity_log').select('*').order('created_at',{ascending:false}).limit(150)
      .then(({data}) => setRows(data || []))
  }, [])
  const kinds = [['all','All'],['discussion_start','Discussions'],['resource_upload','Resources & alerts'],['campaign_launch','Campaigns']]
  const visible = filter === 'all' ? rows : rows.filter(r => r.activity_type === filter)
  const dot = { red:C.coral, green:C.mint, gold:C.gold }
  return (
    <div>
      <div style={{ display:'flex', gap:6, marginBottom:12, flexWrap:'wrap' }}>
        {kinds.map(([k,l]) => <Chip key={k} active={filter===k} onClick={()=>setFilter(k)} color={C.sky}>{l}</Chip>)}
      </div>
      {visible.map((a,i) => (
        <div key={a.id || i} style={{ display:'flex', gap:10, padding:'8px 0', borderBottom:`1px solid ${C.line}` }}>
          <span style={{ width:8, height:8, borderRadius:'50%', marginTop:5, flexShrink:0, background:dot[a.dot_color] || C.gold }}/>
          <div style={{ flex:1 }}>
            <p style={{ fontFamily:C.sans, fontSize:12.5, color:C.txt, margin:0, lineHeight:1.5 }}>{a.description}</p>
            <p style={{ fontFamily:C.sans, fontSize:10, color:C.mut, margin:'1px 0 0' }}>{timeAgo(a.created_at)}{a.entity_title ? ` · ${a.entity_title}` : ''}</p>
          </div>
        </div>
      ))}
    </div>
  )
}

// ── Metrics — resource usage + forum vitality, quantified from activity_log ──
function Metrics() {
  const [stats, setStats] = useState(null)
  useEffect(() => { (async () => {
    const since30 = new Date(Date.now() - 30*24*60*60*1000).toISOString()
    const [act, discs, res, subs] = await Promise.all([
      sb.from('activity_log').select('description,entity_title,created_at').gte('created_at', since30).limit(1000),
      sb.from('discussions').select('subject,reply_count,view_count').order('view_count',{ascending:false}).limit(8),
      sb.from('resources').select('id', { count:'exact', head:true }),
      sb.from('profiles').select('id', { count:'exact', head:true }).eq('digest_subscribed', true),
    ])
    const rows = act.data || []
    const opens  = rows.filter(r => r.description?.includes('opened resource'))
    const shares = rows.filter(r => r.description?.includes('shared resource'))
    const topResources = {}
    ;[...opens, ...shares].forEach(r => { if (r.entity_title) topResources[r.entity_title] = (topResources[r.entity_title]||0)+1 })
    setStats({
      actions30: rows.length, opens: opens.length, shares: shares.length,
      resourceCount: res.count || 0, digestSubs: subs.count || 0,
      topResources: Object.entries(topResources).sort((a,b)=>b[1]-a[1]).slice(0,8),
      topDiscs: discs.data || [],
    })
  })() }, [])
  if (!stats) return <p style={{ fontFamily:C.sans, fontSize:12, color:C.mut }}>Crunching…</p>
  return (
    <div>
      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(140px,1fr))', gap:8, marginBottom:18 }}>
        {[[stats.actions30,'actions · 30 days',C.gold],[stats.opens,'resource opens',C.sky],
          [stats.shares,'resource shares',C.mint],[stats.digestSubs,'digest subscribers',C.lilac],
          [stats.resourceCount,'resources live',C.coral]].map(([v,l,c],i) => (
          <div key={i} style={{ background:C.card, border:`1px solid ${C.line}`, borderRadius:12, padding:'14px 16px' }}>
            <div style={{ fontFamily:C.serif, fontSize:28, fontWeight:700, color:c }}>{v}</div>
            <div style={{ fontFamily:C.sans, fontSize:10.5, color:C.mut, marginTop:2 }}>{l}</div>
          </div>
        ))}
      </div>
      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(280px,1fr))', gap:10 }}>
        <div style={{ background:C.card, border:`1px solid ${C.line}`, borderRadius:12, padding:16 }}>
          <SectionLabel color={C.sky}>Most used resources (30d)</SectionLabel>
          {stats.topResources.length === 0 && <p style={{ fontFamily:C.sans, fontSize:11.5, color:C.mut, fontStyle:'italic' }}>No opens logged yet.</p>}
          {stats.topResources.map(([t,n],i) => (
            <div key={i} style={{ display:'flex', justifyContent:'space-between', gap:10, padding:'6px 0', borderBottom:`1px solid ${C.line}` }}>
              <span style={{ fontFamily:C.sans, fontSize:12, color:C.txt }}>{t.slice(0,48)}</span>
              <b style={{ fontFamily:C.serif, fontSize:15, color:C.sky }}>{n}</b>
            </div>
          ))}
        </div>
        <div style={{ background:C.card, border:`1px solid ${C.line}`, borderRadius:12, padding:16 }}>
          <SectionLabel color={C.mint}>Top discussions</SectionLabel>
          {stats.topDiscs.map((d,i) => (
            <div key={i} style={{ display:'flex', justifyContent:'space-between', gap:10, padding:'6px 0', borderBottom:`1px solid ${C.line}` }}>
              <span style={{ fontFamily:C.sans, fontSize:12, color:C.txt }}>{(d.subject||'').slice(0,44)}</span>
              <span style={{ fontFamily:C.sans, fontSize:11, color:C.mut, whiteSpace:'nowrap' }}>💬{d.reply_count||0} 👁{d.view_count||0}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// ── Members & digest list ────────────────────────────────────────────────────
function Members() {
  const [profiles, setProfiles] = useState([])
  const [orgs, setOrgs] = useState([])
  const [editOrg, setEditOrg] = usePersisted('members.editOrg', null)       // { id, name, short_name, focus_area }
  const [editMember, setEditMember] = usePersisted('members.editMember', null) // { id, full_name }

  const [invites, setInvites] = useState([])
  const loadProfiles = () => sb.from('profiles').select('*').order('created_at',{ascending:false}).limit(300).then(({data}) => setProfiles(data || []))
  const loadOrgs = () => sb.from('organizations').select('*').order('short_name').then(({data}) => setOrgs(data || []))
  const loadInvites = () => sb.from('member_invites').select('*').eq('status','pending').order('created_at',{ascending:false}).then(({data}) => setInvites(data || []))
  useEffect(() => { loadProfiles(); loadOrgs(); loadInvites() }, [])

  const eIn = { fontFamily:C.sans, fontSize:12, padding:'5px 8px', borderRadius:7, border:`1px solid ${C.line}`, background:'#fff', color:C.txt, minWidth:0 }

  // ── Organization actions ──
  const approveOrg = async (o) => {
    const { error } = await sb.from('organizations').update({ approved: true }).eq('id', o.id)
    if (error) toast(error.message,'red'); else { toast('✓ Approved — now in the Directory','green'); loadOrgs() }
  }
  const deleteOrg = async (o) => {
    if (!confirm(`Delete the organization "${o.name}" from the Directory?`)) return
    const { error } = await sb.from('organizations').delete().eq('id', o.id)
    if (error) toast(error.message,'red'); else { toast('Organization deleted','gold'); loadOrgs() }
  }
  const saveOrg = async () => {
    const { id, name, short_name, focus_area, website, contact_email, alt_contact_email } = editOrg
    if (!name.trim()) { toast('Name cannot be empty','red'); return }
    const em = (contact_email || '').trim(), alt = (alt_contact_email || '').trim()
    const okEmail = (x) => !x || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)
    if (!okEmail(em) || !okEmail(alt)) { toast('One of the contact emails doesn’t look right','red'); return }
    const { error } = await sb.from('organizations').update({ name:name.trim(), short_name:(short_name||'').trim()||name.trim(), focus_area:(focus_area||'').trim()||null, website:(website||'').trim()||null, contact_email: em || null, alt_contact_email: alt || null }).eq('id', id)
    if (error) toast(error.message,'red'); else { toast('✓ Saved','green'); setEditOrg(null); loadOrgs() }
  }

  // ── Member actions ──
  const toggleAdmin = async (p) => {
    const { error } = await sb.from('profiles').update({ is_admin: !p.is_admin }).eq('id', p.id)
    if (error) toast(error.message,'red'); else { toast(p.is_admin ? 'Admin removed' : '👑 Made admin','gold'); loadProfiles() }
  }
  const saveMember = async () => {
    const { id, full_name } = editMember
    const { error } = await sb.from('profiles').update({ full_name: full_name.trim() || null }).eq('id', id)
    if (error) toast(error.message,'red'); else { toast('✓ Saved','green'); setEditMember(null); loadProfiles() }
  }
  const deleteMember = async (p) => {
    if (!confirm(`Remove "${p.full_name || 'this member'}" from the members list?\n\n(This deletes their profile. Their login still exists — fully remove it from Supabase → Authentication if needed.)`)) return
    const { error } = await sb.from('profiles').delete().eq('id', p.id)
    if (error) toast(error.message,'red'); else { toast('Member removed','gold'); loadProfiles() }
  }

  // ── Membership vetting ──
  const approveMember = async (p) => {
    const { error } = await sb.from('profiles').update({ approved: true }).eq('id', p.id)
    if (error) toast(error.message,'red'); else { toast('✓ Member approved — they can enter the hub','green'); loadProfiles() }
  }
  const rejectMember = async (p) => {
    if (!confirm(`Reject the request from "${p.full_name || 'this person'}"? This deletes their profile.`)) return
    const { error } = await sb.from('profiles').delete().eq('id', p.id)
    if (error) toast(error.message,'red'); else { toast('Request rejected','gold'); loadProfiles() }
  }
  const dismissInvite = async (iv) => {
    const { error } = await sb.from('member_invites').update({ status: 'declined' }).eq('id', iv.id)
    if (error) toast(error.message,'red'); else { toast('Recommendation dismissed','gold'); loadInvites() }
  }

  const pending = orgs.filter(o => !o.approved)
  const approved = orgs.filter(o => o.approved)
  const subs = profiles.filter(p => p.digest_subscribed)
  const pendingMembers = profiles.filter(p => !p.approved && !p.is_admin)

  return (
    <div>
      {/* Members awaiting approval — the vetting gate */}
      <SectionLabel color={C.coral}>👥 Members awaiting approval ({pendingMembers.length})</SectionLabel>
      {pendingMembers.length === 0 ? (
        <p style={{ fontFamily:C.sans, fontSize:11.5, color:C.mut, margin:'0 0 14px', lineHeight:1.6 }}>
          None waiting. New sign-ups appear here to vet before they can enter the hub.
        </p>
      ) : pendingMembers.map(p => (
        <div key={p.id} style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', gap:10, padding:'10px 0', borderBottom:`1px solid ${C.line}` }}>
          <div style={{ minWidth:0 }}>
            <p style={{ fontFamily:C.sans, fontSize:13, fontWeight:800, color:C.txt, margin:0 }}>
              {p.full_name || '(no name)'} <span style={{ color:C.mut, fontWeight:400, fontSize:10.5 }}>· {timeAgo(p.created_at)}</span>
            </p>
            {p.reason && <p style={{ fontFamily:C.sans, fontSize:11.5, color:C.mut, margin:'2px 0 0', lineHeight:1.5 }}>“{p.reason}”</p>}
          </div>
          <span style={{ display:'flex', gap:6, flexShrink:0 }}>
            <Btn small color={C.mint} onClick={()=>approveMember(p)}>✓ Approve</Btn>
            <Btn small ghost color={C.coral} onClick={()=>rejectMember(p)}>✕ Reject</Btn>
          </span>
        </div>
      ))}
      <div style={{ height:16 }}/>

      {/* Member recommendations put forward by existing members */}
      <SectionLabel color={C.lilac}>🤝 Member recommendations ({invites.length})</SectionLabel>
      {invites.length === 0 ? (
        <p style={{ fontFamily:C.sans, fontSize:11.5, color:C.mut, margin:'0 0 14px', lineHeight:1.6 }}>
          None yet. Members put people forward with the ＋ Invite button; they appear here for context when you review the request.
        </p>
      ) : invites.map(iv => (
        <div key={iv.id} style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', gap:10, padding:'10px 0', borderBottom:`1px solid ${C.line}` }}>
          <div style={{ minWidth:0 }}>
            <p style={{ fontFamily:C.sans, fontSize:13, fontWeight:800, color:C.txt, margin:0 }}>
              {iv.invitee_name || iv.email}{iv.org ? <span style={{ color:C.mut, fontWeight:400 }}> · {iv.org}</span> : null}
            </p>
            <p style={{ fontFamily:C.sans, fontSize:10.5, color:C.mut, margin:'1px 0 0' }}>
              {iv.email} · by {iv.recommender_name || 'a member'} · {timeAgo(iv.created_at)}
            </p>
            {iv.note && <p style={{ fontFamily:C.sans, fontSize:11.5, color:C.mut, margin:'3px 0 0', lineHeight:1.5, fontStyle:'italic' }}>“{iv.note}”</p>}
          </div>
          <Btn small ghost color={C.coral} onClick={()=>dismissInvite(iv)}>✕</Btn>
        </div>
      ))}
      <div style={{ height:16 }}/>

      {/* Pending approvals */}
      <SectionLabel color={C.coral}>🏛 Organizations awaiting approval ({pending.length})</SectionLabel>
      {pending.length === 0 ? (
        <p style={{ fontFamily:C.sans, fontSize:11.5, color:C.mut, margin:'0 0 14px', lineHeight:1.6 }}>
          None pending. New sign-ups land here for approval before joining the public Directory.
        </p>
      ) : pending.map(o => (
        <div key={o.id} style={{ display:'flex', justifyContent:'space-between', alignItems:'center', gap:10, padding:'8px 0', borderBottom:`1px solid ${C.line}` }}>
          <span style={{ fontFamily:C.sans, fontSize:12.5, color:C.txt }}>{o.name}{o.focus_area ? ` · ${o.focus_area}` : ''}</span>
          <span style={{ display:'flex', gap:6 }}>
            <Btn small color={C.mint} onClick={()=>approveOrg(o)}>✓ Approve</Btn>
            <Btn small ghost color={C.coral} onClick={()=>deleteOrg(o)}>✕</Btn>
          </span>
        </div>
      ))}

      {/* Approved orgs — edit / delete */}
      <div style={{ height:14 }}/>
      <SectionLabel color={C.mint}>🏛 Member organizations ({approved.length})</SectionLabel>
      {approved.map(o => editOrg?.id === o.id ? (
        <div key={o.id} style={{ display:'flex', flexWrap:'wrap', gap:6, alignItems:'center', padding:'8px 0', borderBottom:`1px solid ${C.line}` }}>
          <input style={{ ...eIn, flex:'2 1 120px' }} value={editOrg.name} onChange={e=>setEditOrg({ ...editOrg, name:e.target.value })} placeholder="Name"/>
          <input style={{ ...eIn, flex:'1 1 80px' }} value={editOrg.short_name} onChange={e=>setEditOrg({ ...editOrg, short_name:e.target.value })} placeholder="Short"/>
          <input style={{ ...eIn, flex:'2 1 120px' }} value={editOrg.focus_area} onChange={e=>setEditOrg({ ...editOrg, focus_area:e.target.value })} placeholder="Focus area"/>
          <input style={{ ...eIn, flex:'2 1 140px' }} value={editOrg.website} onChange={e=>setEditOrg({ ...editOrg, website:e.target.value })} placeholder="Website (https://…)"/>
          <input type="email" style={{ ...eIn, flex:'2 1 160px' }} value={editOrg.contact_email || ''} onChange={e=>setEditOrg({ ...editOrg, contact_email:e.target.value })} placeholder="Main contact email (partner alerts)"/>
          <input type="email" style={{ ...eIn, flex:'2 1 160px' }} value={editOrg.alt_contact_email || ''} onChange={e=>setEditOrg({ ...editOrg, alt_contact_email:e.target.value })} placeholder="Alternate email (also copied)"/>
          <Btn small color={C.mint} onClick={saveOrg}>Save</Btn>
          <Btn small ghost onClick={()=>setEditOrg(null)}>Cancel</Btn>
        </div>
      ) : (
        <div key={o.id} style={{ display:'flex', justifyContent:'space-between', alignItems:'center', gap:10, padding:'8px 0', borderBottom:`1px solid ${C.line}` }}>
          <span style={{ fontFamily:C.sans, fontSize:12.5, color:C.txt, minWidth:0 }}>{o.short_name || o.name}{o.focus_area ? <span style={{ color:C.mut }}> · {o.focus_area}</span> : null}
            {!(o.contact_email || '').trim() && !(o.alt_contact_email || '').trim() && <span style={{ color:C.coral, fontSize:10.5 }}> · no contact email</span>}</span>
          <span style={{ display:'flex', gap:6, flexShrink:0 }}>
            <Btn small ghost onClick={()=>setEditOrg({ id:o.id, name:o.name||'', short_name:o.short_name||'', focus_area:o.focus_area||'', website:o.website||'', contact_email:o.contact_email||'', alt_contact_email:o.alt_contact_email||'' })}>Edit</Btn>
            <Btn small ghost color={C.coral} onClick={()=>deleteOrg(o)}>🗑</Btn>
          </span>
        </div>
      ))}

      {/* Digest subscribers */}
      <div style={{ height:14 }}/>
      <SectionLabel color={C.lilac}>📧 Digest subscribers ({subs.length})</SectionLabel>
      <p style={{ fontFamily:C.sans, fontSize:11.5, color:C.mut, margin:'0 0 8px', lineHeight:1.6 }}>
        {subs.map(p => p.digest_email || p.full_name).filter(Boolean).join(' · ') || 'None yet — nudge the network from the Forum.'}
      </p>

      {/* All members — edit / delete / admin toggle */}
      <SectionLabel color={C.gold}>👥 All members ({profiles.length})</SectionLabel>
      {profiles.map(p => editMember?.id === p.id ? (
        <div key={p.id} style={{ display:'flex', flexWrap:'wrap', gap:6, alignItems:'center', padding:'8px 0', borderBottom:`1px solid ${C.line}` }}>
          <input style={{ ...eIn, flex:'2 1 140px' }} value={editMember.full_name} onChange={e=>setEditMember({ ...editMember, full_name:e.target.value })} placeholder="Full name"/>
          <Btn small color={C.mint} onClick={saveMember}>Save</Btn>
          <Btn small ghost onClick={()=>setEditMember(null)}>Cancel</Btn>
        </div>
      ) : (
        <div key={p.id} style={{ display:'flex', justifyContent:'space-between', alignItems:'center', gap:10, padding:'8px 0', borderBottom:`1px solid ${C.line}` }}>
          <span style={{ fontFamily:C.sans, fontSize:12.5, color:C.txt, minWidth:0 }}>
            {p.is_admin ? '👑 ' : ''}{p.full_name || '(no name)'} {p.digest_subscribed ? '📧' : ''}
            <span style={{ color:C.mut, fontSize:10.5 }}> · {timeAgo(p.created_at)}</span>
          </span>
          <span style={{ display:'flex', gap:6, flexShrink:0 }}>
            <Btn small ghost color={p.is_admin ? C.coral : C.lilac} onClick={()=>toggleAdmin(p)}>{p.is_admin ? '↓ Unadmin' : '👑 Admin'}</Btn>
            <Btn small ghost onClick={()=>setEditMember({ id:p.id, full_name:p.full_name || '' })}>Edit</Btn>
            <Btn small ghost color={C.coral} onClick={()=>deleteMember(p)}>🗑</Btn>
          </span>
        </div>
      ))}
    </div>
  )
}

// ── Latest desk — "Catch the Latest" on Ukweli's Trending tab ───────────────
// Plain-language breakdowns of court rulings, laws, bills, policies and new
// methods. EN and SW versions share a group_key. The AI helper turns pasted
// notes/article text into a draft the editor must check against the source.
const LATEST_KINDS = [['ruling','Court ruling'],['law','Law'],['bill','Bill'],['policy','Policy'],['method','New option'],['guidance','Guidance'],['service','Service']]
const EMPTY_LATEST = { group_key:'', language:'en', kind:'ruling', title:'', happened_on:'', date_label:'', what_happened:'', what_it_means:'',
  status_note:'', care_note:'', sources:[], pinned:false, active:true }
const slugKey = (t) => (t || 'update').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,40) + '-' + Math.random().toString(36).slice(2,6)

function LatestDesk() {
  const [rows, setRows] = useState([])
  const [form, setForm] = usePersisted('latest.form', EMPTY_LATEST)
  const [editId, setEditId] = usePersisted('latest.editId', null)
  const [notes, setNotes] = usePersisted('latest.notes', '')
  const [busy, setBusy] = useState(false)
  const [drafting, setDrafting] = useState(false)
  const load = () => sb.from('ukweli_updates').select('*').order('pinned',{ascending:false}).order('happened_on',{ascending:false})
    .then(({ data, error }) => { if (error) toast('Couldn’t load updates — has the Latest SQL been run? ' + error.message, 'red'); else setRows(data || []) })
  useEffect(() => { load(); if (editId) scrollToWork('latest-form') }, [])

  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))
  const srcText = (form.sources || []).map(x => (x.label ? x.label + ' | ' : '') + x.url).join('\n')
  const setSources = (txt) => setForm(f => ({ ...f, sources: txt.split('\n').map(l => l.trim()).filter(Boolean).map(l => {
    const i = l.lastIndexOf('|'); return i > 0 ? { label: l.slice(0, i).trim(), url: l.slice(i + 1).trim() } : { label: '', url: l }
  }) }))

  const aiDraft = async () => {
    if (notes.trim().length < 40) { toast('Paste the article text or your notes first (a few sentences at least)', 'red'); return }
    setDrafting(true)
    const { data, error } = await sb.functions.invoke('uliza-draft', { body: { mode:'latest', notes, language: form.language || 'en' } })
    let msg = data?.error || ''
    if (error) { try { const b = await error.context?.json?.(); msg = b?.error || error.message } catch { msg = error.message } }
    if (msg) toast('AI draft failed: ' + msg, 'red')
    else if (data?.update) {
      const u = data.update
      setForm(f => ({ ...f, ...Object.fromEntries(Object.entries(u).filter(([k, v]) => v && k in EMPTY_LATEST)) }))
      toast('✨ Draft filled in — check every fact against the source before publishing', 'gold')
    }
    setDrafting(false)
  }

  const save = async () => {
    if (!form.title.trim() || !form.what_happened.trim()) { toast('Add at least a title and “What happened”', 'red'); return }
    setBusy(true)
    const row = { ...form, group_key: form.group_key || slugKey(form.title), happened_on: form.happened_on || null, updated_at: new Date().toISOString() }
    delete row.id; delete row.created_at
    const q = editId ? sb.from('ukweli_updates').update(row).eq('id', editId) : sb.from('ukweli_updates').insert(row)
    const { error } = await q
    if (error) toast(error.code === '23505' ? 'There is already a version of this item in that language — edit that one instead.' : error.message, 'red')
    else { toast(editId ? '✓ Update saved' : '✓ Published to Catch the Latest', 'green'); setForm(EMPTY_LATEST); setEditId(null); setNotes(''); load() }
    setBusy(false)
  }
  const edit = (r) => { setForm({ ...EMPTY_LATEST, ...r, happened_on: r.happened_on || '' }); setEditId(r.id); scrollToWork('latest-form') }
  const translate = (r, to) => { setForm({ ...EMPTY_LATEST, group_key: r.group_key, kind: r.kind, happened_on: r.happened_on || '', date_label: r.date_label || '', sources: r.sources || [], language: to, pinned: r.pinned }); setEditId(null); setNotes([r.title, r.what_happened, r.what_it_means, r.status_note, r.care_note].filter(Boolean).join('\n\n')); scrollToWork('latest-form') }
  const toggle = async (r, k) => { await sb.from('ukweli_updates').update({ [k]: !r[k] }).eq('id', r.id); load() }

  const groups = {}
  rows.filter(r => r.auto_status !== 'pending').forEach(r => { (groups[r.group_key] = groups[r.group_key] || []).push(r) })
  const lab = { fontFamily:C.sans, fontSize:11, fontWeight:800, color:C.mut, display:'block', margin:'6px 0 3px' }

  return (
    <div>
      <p style={{ fontFamily:C.sans, fontSize:11.5, color:C.mut, margin:'0 0 12px', lineHeight:1.6 }}>
        Shown as “Catch the Latest” at the top of Ukweli’s Trending tab. Write for a 16-year-old: what happened, what it means for them,
        where it stands now. Be precise on law — never say something is “legal now” unless it is — and add helplines for sensitive topics.
        Drafts save automatically on this device.
      </p>

      <AutoDrafts rows={rows.filter(r => r.auto_status === 'pending')} table="ukweli_updates" reload={load} onEdit={edit}
        fields={[['title','Title'],['date_label','Date'],['what_happened','What happened'],['what_it_means','What it means'],['status_note','Where it stands'],['care_note','Care note']]}/>

      <div id="work-latest-form" style={{ background:C.card, border:`1px solid ${C.gold}`, borderRadius:12, padding:14, marginBottom:18 }}>
        <SectionLabel color={C.gold}>{editId ? '✎ Editing update' : '＋ New update'}{form.group_key && !editId ? ' (translation)' : ''}</SectionLabel>

        <label style={lab}>✨ AI helper — paste the article text, judgment summary or your notes</label>
        <textarea style={{ ...inputStyle, minHeight:80 }} value={notes} onChange={e=>setNotes(e.target.value)}
          placeholder="Paste the news article or judgment summary here, then press “Draft with AI”. It fills in the fields below for you to check."/>
        <Btn small ghost color={C.lilac} onClick={aiDraft} disabled={drafting}>{drafting ? 'Drafting…' : '✨ Draft with AI'}</Btn>

        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8, marginTop:12 }}>
          <div><label style={lab}>Type</label>
            <select style={inputStyle} value={form.kind} onChange={set('kind')}>{LATEST_KINDS.map(([k,l]) => <option key={k} value={k}>{l}</option>)}</select></div>
          <div><label style={lab}>Language</label>
            <select style={inputStyle} value={form.language} onChange={set('language')}><option value="en">English</option><option value="sw">Kiswahili</option><option value="sheng">Sheng</option></select></div>
          <div><label style={lab}>Date (for sorting)</label><input type="date" style={inputStyle} value={form.happened_on || ''} onChange={set('happened_on')}/></div>
          <div><label style={lab}>Date as readers see it</label><input style={inputStyle} value={form.date_label || ''} onChange={set('date_label')} placeholder="20 May 2026"/></div>
        </div>
        <label style={lab}>Title (plain, under ~12 words)</label>
        <input style={inputStyle} value={form.title} onChange={set('title')}/>
        <label style={lab}>What happened</label>
        <textarea style={{ ...inputStyle, minHeight:90 }} value={form.what_happened} onChange={set('what_happened')}/>
        <label style={lab}>What it means for you</label>
        <textarea style={{ ...inputStyle, minHeight:90 }} value={form.what_it_means} onChange={set('what_it_means')}/>
        <label style={lab}>Where it stands now (in force / under appeal / pending…)</label>
        <input style={inputStyle} value={form.status_note || ''} onChange={set('status_note')}/>
        <label style={lab}>Help & care note (helplines, content note) — optional</label>
        <input style={inputStyle} value={form.care_note || ''} onChange={set('care_note')}/>
        <label style={lab}>Sources — one per line: Label | https://link</label>
        <textarea style={{ ...inputStyle, minHeight:60 }} value={srcText} onChange={e=>setSources(e.target.value)}/>
        <label style={{ fontFamily:C.sans, fontSize:12, color:C.txt, display:'flex', gap:8, alignItems:'center', margin:'4px 0' }}>
          <input type="checkbox" checked={!!form.pinned} onChange={set('pinned')}/> Pin to the top
        </label>
        <label style={{ fontFamily:C.sans, fontSize:12, color:C.txt, display:'flex', gap:8, alignItems:'center', margin:'4px 0 10px' }}>
          <input type="checkbox" checked={form.active !== false} onChange={set('active')}/> Show in the app
        </label>
        <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
          <Btn small color={C.mint} onClick={save} disabled={busy}>{busy ? 'Saving…' : (editId ? '✓ Save changes' : '✓ Publish')}</Btn>
          {(editId || form.title || notes) && <Btn small ghost onClick={()=>{ setForm(EMPTY_LATEST); setEditId(null); setNotes('') }}>Clear form</Btn>}
        </div>
      </div>

      <SectionLabel color={C.sky}>Published & hidden updates ({Object.keys(groups).length})</SectionLabel>
      {Object.entries(groups).map(([gk, list]) => (
        <div key={gk} style={{ background:C.card, border:`1px solid ${C.line}`, borderLeft:`3px solid ${C.sky}`, borderRadius:12, padding:12, marginBottom:8 }}>
          {list.map(r => (
            <div key={r.id} style={{ marginBottom:6 }}>
              <p style={{ fontFamily:C.sans, fontSize:13, fontWeight:800, color:C.txt, margin:0 }}>
                {r.pinned ? '📌 ' : ''}{r.title} <span style={{ fontWeight:600, color:C.mut, fontSize:11 }}>· {r.language} · {r.kind} · {r.date_label || r.happened_on || ''}{r.active ? '' : ' · hidden'}</span>
              </p>
              <div style={{ display:'flex', gap:6, flexWrap:'wrap', marginTop:5 }}>
                <Btn small ghost onClick={()=>edit(r)}>Edit</Btn>
                <Btn small ghost onClick={()=>toggle(r,'active')}>{r.active ? 'Hide' : 'Show'}</Btn>
                <Btn small ghost onClick={()=>toggle(r,'pinned')}>{r.pinned ? 'Unpin' : 'Pin'}</Btn>
              </div>
            </div>
          ))}
          <div style={{ display:'flex', gap:6, flexWrap:'wrap' }}>
            {[['sw','Kiswahili'],['sheng','Sheng']].filter(([k]) => !list.some(r => r.language === k)).map(([k, l]) => (
              <Btn key={k} small ghost color={C.lilac} onClick={()=>translate(list.find(r => r.language === 'en') || list[0], k)}>＋ Add {l} version</Btn>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

// Split a message into its separate questions: one per "?" or line, list numbering removed.
// (Same rule the uliza-draft function uses, so the ticks match what the AI is told.)
function splitQuestionParts(text) {
  const parts = String(text || '').replace(/\r/g, '')
    .split(/(?<=\?)\s+|\n+/)
    .map(s => s.replace(/^\s*(?:\(?\d+[.):]|\(?[a-e][.)]|[-•*])\s*/i, '').trim())
    .filter(s => s.length > 3)
  return parts.length > 1 ? parts.slice(0, 10) : []
}

// Voice notes (Dec 2026): shown as the question until the audio is transcribed.
// Must match VOICE_PLACEHOLDER in the turnstile-verify and uliza-transcribe functions.
const VOICE_PLACEHOLDER = '🎙 Voice note — listen to it in the Uliza desk'
const VOICE_CONSENT = {
  answer_only:   ['🔒 Answer only', 'Asker said: just answer me. The recording is deleted when you answer or hide. Don’t use it on the podcast.'],
  podcast_read:  ['🗣 Podcast: read out only', 'Asker agreed the question can be used on the podcast but NOT their voice (under 18, or prefers not to be heard). Read it out; the recording is deleted when you answer.'],
  podcast_voice: ['🎙 Podcast: voice OK (18+)', 'Asker says they are 18+ and agreed their voice note can be played — ALTERED so they can’t be recognised. The recording is kept in the Mailbag until you delete it there.'],
}
const isPodcastConsent = (c) => c === 'podcast_read' || c === 'podcast_voice'
// What the AI draft sees: the typed text plus the voice-note transcript, if different.
function fullQuestion(q) {
  const typed = String(q.question || '').replace(VOICE_PLACEHOLDER, '').trim()
  const said = String(q.voice_transcript || '').trim()
  if (!said || typed.includes(said)) return typed || said
  return typed ? `${typed}\n\n(Said in their voice note:) ${said}` : said
}

// ── Uliza desk — answer the youth PWA's anonymous questions ──────────────────
// Drafts are kept per question (localStorage) so an answer in progress survives
// switching desks, reloading or closing the app; the question you were last
// working on is scrolled back into view and highlighted.
function UlizaDesk({ session, onChange }) {
  const [pending, setPending] = useState(null)
  const [answers, setAnswers] = usePersisted('uliza.answers', {})
  const [aiDrafted, setAiDrafted] = usePersisted('uliza.aiDrafted', {})   // ids whose text came from an AI draft
  const [focus, setFocus] = usePersisted('uliza.focus', null)            // question last worked on
  const [prevDraft, setPrevDraft] = usePersisted('uliza.prevDraft', {})  // your text before an AI (re)draft replaced it
  const [busy, setBusy] = useState(null)
  const [drafting, setDrafting] = useState(null)
  const [fixing, setFixing] = useState(null)        // question id with the "Not complete?" panel open
  const [fixTicks, setFixTicks] = useState({})      // part index → ticked as missing
  const [fixNote, setFixNote] = useState('')
  const [photos, setPhotos] = useState({})          // id → short-lived signed URL (private bucket)
  const [voices, setVoices] = useState({})          // id → short-lived signed URL (private uliza-voice bucket)
  const [transcribing, setTranscribing] = useState(null)
  const [qEdit, setQEdit] = usePersisted('uliza.qEdit', {})  // id → question text as it will appear with the answer
  const [showPublished, setShowPublished] = usePersisted('uliza.showPublished', false)

  // Delete a question's photo from the private bucket (after answering / hiding).
  const dropPhoto = async (q) => {
    if (!q.photo_path) return
    await sb.storage.from('uliza-photos').remove([q.photo_path])
    await sb.from('uliza_questions').update({ photo_path: null }).eq('id', q.id)
  }

  // Delete a question's voice note after answering / hiding — unless an 18+ asker
  // agreed it can be played on the podcast (then it lives on in the Mailbag).
  const dropVoice = async (q) => {
    if (!q.voice_path || q.voice_consent === 'podcast_voice') return
    await sb.storage.from('uliza-voice').remove([q.voice_path])
    await sb.from('uliza_questions').update({ voice_path: null }).eq('id', q.id)
  }
  const retranscribe = async (q) => {
    setTranscribing(q.id)
    const { data, error } = await sb.functions.invoke('uliza-transcribe', { body: { id: q.id } })
    let msg = data?.error || ''
    if (error) { try { const b = await error.context?.json?.(); msg = b?.error || error.message } catch { msg = error.message } }
    setTranscribing(null)
    if (msg) toast('Transcription failed: ' + msg, 'red')
    else { toast('🎙 Transcribed — check it against the recording', 'green'); setQEdit(m => { const n = { ...m }; delete n[q.id]; return n }); load() }
  }

  const load = () => sb.from('uliza_questions').select('*').eq('status','pending')
    .order('created_at',{ascending:true}).limit(200).then(async ({data, error}) => {
      if (error) { toast('Couldn’t load the queue — your drafts are safe. ' + error.message, 'red'); setPending(p => p || []); return }
      const rows = data || []
      setPending(rows); onChange?.()
      // Forget a draft ONLY once that question is confirmed answered or hidden.
      // (A failed or partial load must never wipe someone's work.)
      const live = new Set(rows.map(r => String(r.id)))
      const orphanIds = Object.keys(getPersisted('uliza.answers', {})).filter(k => !live.has(k))
      if (orphanIds.length) {
        const { data: done, error: e2 } = await sb.from('uliza_questions').select('id,status').in('id', orphanIds)
        if (!e2) {
          const closed = new Set((done || []).filter(d => d.status !== 'pending').map(d => String(d.id)))
          const drop = (a) => Object.fromEntries(Object.entries(a).filter(([k]) => !closed.has(k)))
          setAnswers(drop); setAiDrafted(drop); setPrevDraft(drop)
        }
      }
      rows.filter(r => r.photo_path).forEach(r =>
        sb.storage.from('uliza-photos').createSignedUrl(r.photo_path, 3600)
          .then(({ data }) => data?.signedUrl && setPhotos(m => ({ ...m, [r.id]: data.signedUrl }))))
      rows.filter(r => r.voice_path).forEach(r =>
        sb.storage.from('uliza-voice').createSignedUrl(r.voice_path, 3600)
          .then(({ data }) => data?.signedUrl && setVoices(m => ({ ...m, [r.id]: data.signedUrl }))))
    })
  useEffect(() => { load() }, [])
  useEffect(() => { if (pending && focus) scrollToWork(focus) }, [pending === null])

  const edit = (id, text) => { setAnswers(a => ({ ...a, [id]: text })); setFocus(id) }

  // AI proposes a draft; a human reviews/edits it in the box before publishing.
  // fix = { missing:[…], instruction } → send the current draft back so the AI
  // rewrites it to answer every part of the question.
  const draft = async (q, fix) => {
    setDrafting(q.id); setFocus(q.id)
    const body = { question: fullQuestion({ ...q, question: qEdit[q.id] ?? q.question }), language: q.language || 'en' }
    if (fix) Object.assign(body, { previous_draft: answers[q.id] || '', missing: fix.missing, instruction: fix.instruction })
    const { data, error } = await sb.functions.invoke('uliza-draft', { body })
    // supabase-js hides the function's own error message behind a generic
    // "non-2xx status" — dig it out so the toast says what actually went wrong.
    let msg = data?.error || ''
    if (error) {
      try { const b = await error.context?.json?.(); msg = b?.error || b?.message || error.message } catch { msg = error.message }
    }
    if (msg) toast('AI draft failed: ' + msg, 'red')
    else if (data?.draft) {
      const mine = (answers[q.id] || '').trim()
      if (mine && !aiDrafted[q.id]) setPrevDraft(p => ({ ...p, [q.id]: answers[q.id] }))   // keep your own words
      setAnswers(a => ({ ...a, [q.id]: data.draft }))
      setAiDrafted(m => ({ ...m, [q.id]: true }))
      toast(fix ? '✨ Redrafted to cover every part — check each one is answered' : '✨ AI draft ready — check it answers the actual question, then edit before publishing', 'gold')
      if (fix) { setFixing(null); setFixTicks({}); setFixNote('') }
    }
    setDrafting(null)
  }

  const publish = async (q) => {
    const text = (answers[q.id] || '').trim()
    if (text.length < 20) { toast('Write a fuller answer — a young person is trusting this', 'red'); return }
    const qText = String(qEdit[q.id] ?? q.question ?? '').trim()
    if (q.voice_path && (qText.includes(VOICE_PLACEHOLDER) || qText.length < 8)) {
      toast('Type the question from the voice note first (or tap “Transcribe”) — it is shown with your answer', 'red'); return
    }
    setBusy(q.id)
    const { error } = await sb.from('uliza_questions').update({
      ...(qText !== q.question ? { question: qText } : {}),
      status:'answered', answer:text,
      answered_by: (session.name || 'Verified health professional'),
      answered_at: new Date().toISOString(),
    }).eq('id', q.id)
    if (error) toast(error.message,'red')
    else {
      await dropPhoto(q)
      // Asker agreed the question can be used on the podcast → straight into the Mailbag.
      if (isPodcastConsent(q.voice_consent)) await addToMailbag({ ...q, question: qText }, true)
      await dropVoice(q)
      setQEdit(m => { const n = { ...m }; delete n[q.id]; return n })
      toast(q.keep_private ? '✓ Answer sent privately to the asker' : '✓ Published to Ukweli','green'); if (focus === q.id) setFocus(null); load()
    }
    setBusy(null)
  }
  const hide = async (q) => {
    await sb.from('uliza_questions').update({ status:'hidden' }).eq('id', q.id)
    await dropPhoto(q)
    if (q.voice_path) {   // hidden questions never go to the podcast — always delete the recording
      await sb.storage.from('uliza-voice').remove([q.voice_path])
      await sb.from('uliza_questions').update({ voice_path: null }).eq('id', q.id)
    }
    toast('Hidden — the asker is told to contact One2One 1190 or a clinic','gold'); if (focus === q.id) setFocus(null); load()
  }

  const addToMailbag = async (q, quiet) => {
    const { data: already } = await sb.from('podcast_mailbag').select('id').eq('source_question_id', q.id).limit(1)
    if (already?.length) { if (!quiet) toast('Already in the mailbag', 'gold'); return }
    const title = (String(q.question || '').includes(VOICE_PLACEHOLDER) ? (q.voice_transcript || q.question) : q.question || '').trim().slice(0, 120)
    const row = { source_question_id: q.id, title, status: 'idea' }
    if (q.voice_path || q.voice_consent) {
      row.voice_consent = q.voice_consent || 'answer_only'
      if (q.voice_consent === 'podcast_voice') row.voice_path = q.voice_path
      row.note = (q.voice_transcript ? `Voice note transcript: ${q.voice_transcript}\n\n` : '') + (VOICE_CONSENT[row.voice_consent]?.[1] || '')
    }
    const { error } = await sb.from('podcast_mailbag').insert(row)
    if (error) toast(error.message, 'red'); else if (!quiet) toast('📨 Added to the podcast mailbag', 'green')
  }
  const LANG = { en:'English', sw:'Kiswahili', sheng:'Sheng' }
  const list = pending || []
  return (
    <div>
      <p style={{ fontFamily:C.sans, fontSize:11.5, color:C.mut, margin:'0 0 12px', lineHeight:1.6 }}>
        Anonymous questions from the Ukweli youth PWA. The asker reads your answer with their private code in
        “My questions”. Shared answers also appear in the public list, credited to you — never to the asker.
        <strong style={{ color:C.txt }}> 🔒 Private</strong> questions are only ever shown to the asker.
        Drafts save automatically on this device.
      </p>
      {pending === null && <p style={{ fontFamily:C.sans, fontSize:12, color:C.mut, fontStyle:'italic' }}>Loading…</p>}
      {pending !== null && list.length === 0 && <p style={{ fontFamily:C.sans, fontSize:12, color:C.mut, fontStyle:'italic' }}>Queue empty — every question answered. 🎉</p>}
      {list.map(q => {
        const isFocus = focus === q.id
        const hasDraft = !!(answers[q.id] || '').trim()
        return (
        <div key={q.id} id={'work-' + q.id} style={{ background:C.card, border:`1px solid ${isFocus ? C.gold : C.line}`, borderLeft:`3px solid ${q.keep_private ? C.lilac : C.mint}`,
          borderRadius:12, padding:16, marginBottom:10, boxShadow: isFocus ? `0 0 0 2px ${C.gold}33` : 'none' }}>
          <p style={{ fontFamily:C.sans, fontSize:14, fontWeight:800, color:C.txt, margin:'0 0 4px', whiteSpace:'pre-line' }}>{q.question}</p>
          <p style={{ fontFamily:C.sans, fontSize:10.5, color:C.mut, margin:'0 0 10px' }}>
            asked {timeAgo(q.created_at)} · {LANG[q.language] || q.language || 'English'} — answer in this language
            {q.keep_private && <span style={{ color:C.lilac, fontWeight:800 }}> · 🔒 Private — only the asker will see the answer</span>}
            {hasDraft && <span style={{ color:C.gold, fontWeight:800 }}> · ✎ draft saved</span>}
          </p>
          {q.photo_path && (
            <div style={{ margin:'0 0 10px' }}>
              {photos[q.id]
                ? <a href={photos[q.id]} target="_blank" rel="noopener noreferrer"><img src={photos[q.id]} alt="Photo sent with the question"
                    style={{ maxWidth:'100%', maxHeight:260, borderRadius:10, border:`1px solid ${C.line}`, display:'block' }}/></a>
                : <p style={{ fontFamily:C.sans, fontSize:11, color:C.mut, margin:0 }}>📷 Loading photo…</p>}
              <p style={{ fontFamily:C.sans, fontSize:10.5, color:C.mut, margin:'4px 0 0' }}>
                📷 Private photo — only admins can see it. It is deleted automatically when you answer or hide this question.
                The AI draft does not see the photo, so describe anything relevant in your answer yourself.
              </p>
            </div>
          )}
          {q.voice_path && (
            <div style={{ margin:'0 0 10px', padding:10, borderRadius:10, background:C.bg || '#F6F7FB', border:`1px solid ${C.line}` }}>
              <p style={{ fontFamily:C.sans, fontSize:11.5, fontWeight:800, color:C.txt, margin:'0 0 6px' }}>
                🎙 Voice note{q.voice_seconds ? ` · ${Math.floor(q.voice_seconds/60)}:${String(q.voice_seconds%60).padStart(2,'0')}` : ''}
                <span title={VOICE_CONSENT[q.voice_consent || 'answer_only']?.[1]} style={{ marginLeft:8, color: isPodcastConsent(q.voice_consent) ? C.sky : C.lilac }}>
                  {VOICE_CONSENT[q.voice_consent || 'answer_only']?.[0]}
                </span>
              </p>
              {voices[q.id]
                ? <audio controls preload="none" src={voices[q.id]} style={{ width:'100%', height:38 }}/>
                : <p style={{ fontFamily:C.sans, fontSize:11, color:C.mut, margin:0 }}>Loading recording…</p>}
              <p style={{ fontFamily:C.sans, fontSize:10.5, color:C.mut, margin:'6px 0 0', lineHeight:1.5 }}>
                {VOICE_CONSENT[q.voice_consent || 'answer_only']?.[1]}
              </p>
              <p style={{ fontFamily:C.sans, fontSize:10.5, fontWeight:800, color:C.mut, margin:'8px 0 4px' }}>
                Question text — shown with your answer. Check it against the recording (Sheng transcripts can be rough):
              </p>
              <textarea style={{ ...inputStyle, minHeight:60, fontSize:13 }} value={qEdit[q.id] ?? (q.question || '')}
                onChange={e=>{ const v = e.target.value; setQEdit(m => ({ ...m, [q.id]: v })); setFocus(q.id) }}/>
              {q.voice_transcript && (qEdit[q.id] ?? q.question) !== q.voice_transcript && (
                <p style={{ fontFamily:C.sans, fontSize:10.5, color:C.mut, margin:'4px 0 0', lineHeight:1.5, whiteSpace:'pre-line' }}>
                  <b>Machine transcript:</b> {q.voice_transcript}
                </p>
              )}
              <div style={{ marginTop:6 }}>
                <Btn small ghost color={C.lilac} onClick={()=>retranscribe(q)} disabled={transcribing===q.id}>
                  {transcribing===q.id ? 'Transcribing…' : (q.voice_transcript ? '🔁 Transcribe again' : '📝 Transcribe')}
                </Btn>
              </div>
            </div>
          )}
          {aiDrafted[q.id] && (
            <p style={{ fontFamily:C.sans, fontSize:10.5, fontWeight:800, color:C.gold, margin:'0 0 6px', lineHeight:1.5 }}>
              ✨ AI draft — before publishing, check: does it answer exactly what was asked? Is the grammar and tone right for a young Kenyan? Are the facts correct? You are the professional the answer is credited to.
            </p>
          )}
          <textarea style={{ ...inputStyle, minHeight:110 }} placeholder="Write the answer a trusted health worker would give — or generate an AI draft to edit…"
            value={answers[q.id] || ''} onFocus={()=>setFocus(q.id)} onChange={e=>edit(q.id, e.target.value)}/>
          <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
            <Btn small ghost color={C.lilac} onClick={()=>draft(q)} disabled={drafting===q.id}>
              {drafting===q.id ? 'Drafting…' : (answers[q.id] ? '✨ Redraft' : '✨ AI draft')}
            </Btn>
            <Btn small onClick={()=>publish(q)} disabled={busy===q.id} color={C.mint}>
              {busy===q.id ? 'Publishing…' : (q.keep_private ? '✓ Send answer' : '✓ Publish answer')}
            </Btn>
            <Btn small ghost onClick={()=>hide(q)}>Hide</Btn>
            {hasDraft && (
              <Btn small ghost color={C.coral} onClick={()=>{ setFixing(fixing === q.id ? null : q.id); setFixTicks({}); setFixNote('') }}>
                ⚠ Not complete?
              </Btn>
            )}
            <Btn small ghost color={C.sky} onClick={()=>addToMailbag(q)}>📨 Mailbag</Btn>
            {prevDraft[q.id] && (
              <Btn small ghost onClick={()=>{ setAnswers(a => ({ ...a, [q.id]: prevDraft[q.id] })); setAiDrafted(m => { const n = { ...m }; delete n[q.id]; return n }); setPrevDraft(p => { const n = { ...p }; delete n[q.id]; return n }) }}>
                ↩ Restore my own draft
              </Btn>
            )}
          </div>
          {fixing === q.id && (() => {
            const parts = splitQuestionParts(fullQuestion({ ...q, question: qEdit[q.id] ?? q.question }))
            const send = () => {
              const missing = parts.filter((_, i) => fixTicks[i])
              if (!missing.length && !fixNote.trim() && parts.length) { toast('Tick the questions it missed, or say what’s missing', 'red'); return }
              draft(q, { missing, instruction: fixNote.trim() || (parts.length ? '' : 'Answer every part of what was asked.') })
            }
            return (
              <div style={{ background:'#FFF4EF', border:`1px solid ${C.coral}44`, borderRadius:10, padding:12, marginTop:8 }}>
                <p style={{ fontFamily:C.sans, fontSize:12.5, fontWeight:800, color:C.txt, margin:'0 0 2px' }}>Ask the AI to answer everything</p>
                <p style={{ fontFamily:C.sans, fontSize:10.5, color:C.mut, margin:'0 0 8px', lineHeight:1.5 }}>
                  The AI rewrites the draft in the box, keeping what was right. Your current text is kept so you can restore it.
                </p>
                {parts.length > 0 ? (<>
                  <p style={{ fontFamily:C.sans, fontSize:11, fontWeight:800, color:C.mut, margin:'0 0 6px' }}>
                    This message asks {parts.length} things. Tick the ones the draft missed or answered badly:
                  </p>
                  {parts.map((p, i) => (
                    <label key={i} style={{ display:'flex', gap:8, alignItems:'flex-start', fontFamily:C.sans, fontSize:12.5, color:C.txt, margin:'0 0 6px', cursor:'pointer', lineHeight:1.45 }}>
                      <input type="checkbox" checked={!!fixTicks[i]} onChange={e => setFixTicks(t => ({ ...t, [i]: e.target.checked }))} style={{ marginTop:3, width:16, height:16, flex:'0 0 auto' }}/>
                      <span><strong>{i + 1}.</strong> {p}</span>
                    </label>
                  ))}
                </>) : (
                  <p style={{ fontFamily:C.sans, fontSize:11, color:C.mut, margin:'0 0 6px' }}>Say what the draft left out.</p>
                )}
                <textarea style={{ ...inputStyle, minHeight:46, background:'#fff' }} value={fixNote} onChange={e => setFixNote(e.target.value)}
                  placeholder="Optional — e.g. “It skipped where to get the implant for free in Homa Bay.”"/>
                <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
                  <Btn small color={C.coral} onClick={send} disabled={drafting === q.id}>{drafting === q.id ? 'Redrafting…' : '✨ Redraft — answer all'}</Btn>
                  {parts.length > 0 && <Btn small ghost onClick={() => setFixTicks(Object.fromEntries(parts.map((_, i) => [i, true])))}>Tick all</Btn>}
                  <Btn small ghost onClick={() => setFixing(null)}>Cancel</Btn>
                </div>
              </div>
            )
          })()}
        </div>
      )})}

      <div style={{ marginTop:22 }}>
        <Btn small ghost onClick={()=>setShowPublished(v => !v)}>
          {showPublished ? '▲ Hide published answers' : '▼ Review published answers (quality check)'}
        </Btn>
        {showPublished && <PublishedAnswers/>}
      </div>
    </div>
  )
}

// Quality check for answers already live (youth said some felt generic,
// mismatched or had grammar slips). Edit in place, or unpublish back to the queue.
function PublishedAnswers() {
  const [rows, setRows] = useState(null)
  const [edits, setEdits] = usePersisted('uliza.publishedEdits', {})
  const [busy, setBusy] = useState(null)
  const load = () => sb.from('uliza_questions').select('*').eq('status','answered')
    .order('answered_at',{ ascending:false }).limit(100).then(({ data }) => setRows(data || []))
  useEffect(() => { load() }, [])
  const save = async (q) => {
    const text = (edits[q.id] ?? q.answer ?? '').trim()
    if (text.length < 20) { toast('Answer is too short','red'); return }
    setBusy(q.id)
    const { error } = await sb.from('uliza_questions').update({ answer:text }).eq('id', q.id)
    if (error) toast(error.message,'red')
    else { toast('✓ Answer updated','green'); setEdits(e => { const n = { ...e }; delete n[q.id]; return n }); load() }
    setBusy(null)
  }
  const unpublish = async (q) => {
    setBusy(q.id)
    const { error } = await sb.from('uliza_questions').update({ status:'pending' }).eq('id', q.id)
    if (error) toast(error.message,'red'); else { toast('Moved back to the queue','gold'); load() }
    setBusy(null)
  }
  if (rows === null) return <p style={{ fontFamily:C.sans, fontSize:12, color:C.mut, fontStyle:'italic', marginTop:10 }}>Loading…</p>
  return (
    <div style={{ marginTop:12 }}>
      <p style={{ fontFamily:C.sans, fontSize:11, color:C.mut, margin:'0 0 10px', lineHeight:1.55 }}>
        For each one, check: does the first sentence answer exactly what was asked? Is it correct, in the asker’s language,
        with clean grammar and a warm, non-judgemental tone? Edits save as drafts on this device until you press Save.
      </p>
      {rows.length === 0 && <p style={{ fontFamily:C.sans, fontSize:12, color:C.mut, fontStyle:'italic' }}>Nothing published yet.</p>}
      {rows.map(q => (
        <div key={q.id} id={'work-pub-' + q.id} style={{ background:C.card, border:`1px solid ${C.line}`, borderLeft:`3px solid ${C.sky}`, borderRadius:12, padding:14, marginBottom:9 }}>
          <p style={{ fontFamily:C.sans, fontSize:13, fontWeight:800, color:C.txt, margin:'0 0 4px', whiteSpace:'pre-line' }}>{q.question}</p>
          <p style={{ fontFamily:C.sans, fontSize:10.5, color:C.mut, margin:'0 0 8px' }}>
            {q.language || 'en'} · answered {timeAgo(q.answered_at)} by {q.answered_by || '—'}{q.keep_private ? ' · 🔒 private' : ' · public'}
            {edits[q.id] !== undefined && <span style={{ color:C.gold, fontWeight:800 }}> · ✎ unsaved edit</span>}
          </p>
          <textarea style={{ ...inputStyle, minHeight:100 }} value={edits[q.id] ?? q.answer ?? ''}
            onChange={e => setEdits(x => ({ ...x, [q.id]: e.target.value }))}/>
          <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
            <Btn small color={C.mint} onClick={()=>save(q)} disabled={busy===q.id || edits[q.id] === undefined}>✓ Save edit</Btn>
            {edits[q.id] !== undefined && <Btn small ghost onClick={()=>setEdits(e => { const n = { ...e }; delete n[q.id]; return n })}>Discard edit</Btn>}
            <Btn small ghost onClick={()=>unpublish(q)} disabled={busy===q.id}>↩ Back to queue</Btn>
          </div>
        </div>
      ))}
    </div>
  )
}

// ── Hebu Fika desk — moderate youth facility reviews & suggestions ───────────
const FIKA_ATTR = {
  private:'🔒 Private', friendly:'😊 Friendly', affordable:'💰 Affordable',
  fast:'⏱️ Short wait', nonjudgmental:'🤝 Non-judgmental', stocked:'📦 Well stocked',
}
const slugify = (s) => 'f-sug-' + (s||'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,40) + '-' + Math.random().toString(36).slice(2,6)

function FikaDesk({ onChange }) {
  const [facMap, setFacMap] = useState({})
  const [reviews, setReviews] = useState([])
  const [suggs, setSuggs] = useState([])
  const [busy, setBusy] = useState(null)
  const [facs, setFacs] = useState([])
  const [facCounty, setFacCounty] = usePersisted('fika.facCounty', 'Nairobi')
  const [facEdit, setFacEdit] = usePersisted('fika.facEdit', null)   // facility being edited (draft survives navigation)

  const load = async () => {
    const [f, r, s] = await Promise.all([
      sb.from('fika_facilities').select('*').order('name'),
      sb.from('fika_reviews').select('*').eq('status','pending').order('created_at',{ascending:true}).limit(80),
      sb.from('fika_suggestions').select('*').eq('status','pending').order('created_at',{ascending:true}).limit(80),
    ])
    const m = {}; (f.data||[]).forEach(x => { m[x.id] = x.name }); setFacMap(m); setFacs(f.data || [])
    setReviews(r.data || []); setSuggs(s.data || [])
    onChange?.()
  }
  useEffect(() => { load() }, [])
  useEffect(() => { if (facEdit && facs.length) scrollToWork(facEdit.id) }, [facs.length > 0])

  const setReview = async (id, status) => {
    setBusy(id)
    const { error } = await sb.from('fika_reviews').update({ status }).eq('id', id)
    if (error) toast(error.message,'red'); else { toast(status==='published'?'✓ Published to Ukweli':'Hidden', status==='published'?'green':'gold'); load() }
    setBusy(null)
  }
  const addSuggestion = async (s) => {
    setBusy(s.id)
    const { error: e1 } = await sb.from('fika_facilities').insert({
      id: slugify(s.name), name: s.name, county: s.county, area: s.area || null,
      kind: 'ngo', services: [], verified: false, active: true,
    })
    if (e1) { toast(e1.message,'red'); setBusy(null); return }
    await sb.from('fika_suggestions').update({ status:'added' }).eq('id', s.id)
    toast('✓ Added to Hebu Fika','green'); load(); setBusy(null)
  }
  const saveFacility = async () => {
    const e = facEdit; if (!e) return
    setBusy(e.id)
    const services = Array.isArray(e.services) ? e.services : String(e.services || '').split(',').map(x => x.trim()).filter(Boolean)
    const { error } = await sb.from('fika_facilities').update({
      name: e.name, area: e.area || null, kind: e.kind || 'public', services, verified: !!e.verified, active: e.active !== false,
      cost_level: e.cost_level || null, cost_note: e.cost_note || null, hours: e.hours || null,
      phone: e.phone || null, age_note: e.age_note || null, last_verified: e.last_verified || null,
    }).eq('id', e.id)
    if (error) toast(error.message, 'red')
    else { toast('✓ Facility updated', 'green'); setFacEdit(null); load() }
    setBusy(null)
  }
  const rejectSuggestion = async (s) => {
    await sb.from('fika_suggestions').update({ status:'rejected' }).eq('id', s.id)
    toast('Rejected','gold'); load()
  }

  return (
    <div>
      <p style={{ fontFamily:C.sans, fontSize:11.5, color:C.mut, margin:'0 0 14px', lineHeight:1.6 }}>
        Anonymous facility reviews and suggested places from the Ukweli youth PWA. Published reviews
        appear in Hebu Fika instantly and feed each facility’s rating; added suggestions become new listings.
      </p>

      <SectionLabel color={C.mint}>⭐ Pending reviews ({reviews.length})</SectionLabel>
      {reviews.length === 0 && <p style={{ fontFamily:C.sans, fontSize:12, color:C.mut, fontStyle:'italic', marginBottom:18 }}>No reviews waiting.</p>}
      {reviews.map(r => (
        <div key={r.id} style={{ background:C.card, border:`1px solid ${C.line}`, borderLeft:`3px solid ${C.mint}`,
          borderRadius:12, padding:14, marginBottom:9 }}>
          <p style={{ fontFamily:C.sans, fontSize:13, fontWeight:800, color:C.txt, margin:'0 0 3px' }}>
            {facMap[r.facility_id] || r.facility_id}
          </p>
          <p style={{ fontFamily:C.sans, fontSize:12, color:C.gold, margin:'0 0 6px' }}>{'★'.repeat(r.rating)}{'☆'.repeat(5-r.rating)}</p>
          {(r.attributes||[]).length > 0 && (
            <p style={{ fontFamily:C.sans, fontSize:11, color:C.mut, margin:'0 0 6px' }}>
              {r.attributes.map(a => FIKA_ATTR[a] || a).join(' · ')}
            </p>
          )}
          {r.comment && <p style={{ fontFamily:C.sans, fontSize:12.5, color:C.txt, lineHeight:1.6, margin:'0 0 8px' }}>“{r.comment}”</p>}
          <p style={{ fontFamily:C.sans, fontSize:10, color:C.mut, margin:'0 0 10px' }}>{timeAgo(r.created_at)} · {r.language || 'en'}</p>
          <div style={{ display:'flex', gap:8 }}>
            <Btn small onClick={()=>setReview(r.id,'published')} disabled={busy===r.id} color={C.mint}>
              {busy===r.id ? 'Working…' : '✓ Publish'}
            </Btn>
            <Btn small ghost onClick={()=>setReview(r.id,'hidden')}>Hide</Btn>
          </div>
        </div>
      ))}

      <SectionLabel color={C.gold}>📍 Suggested places ({suggs.length})</SectionLabel>
      {suggs.length === 0 && <p style={{ fontFamily:C.sans, fontSize:12, color:C.mut, fontStyle:'italic' }}>No suggestions waiting.</p>}
      {suggs.map(s => (
        <div key={s.id} style={{ background:C.card, border:`1px solid ${C.line}`, borderLeft:`3px solid ${C.gold}`,
          borderRadius:12, padding:14, marginBottom:9 }}>
          <p style={{ fontFamily:C.sans, fontSize:13.5, fontWeight:800, color:C.txt, margin:'0 0 2px' }}>{s.name}</p>
          <p style={{ fontFamily:C.sans, fontSize:11.5, color:C.mut, margin:'0 0 6px' }}>📍 {s.area ? s.area + ' · ' : ''}{s.county}</p>
          {s.note && <p style={{ fontFamily:C.sans, fontSize:12.5, color:C.txt, lineHeight:1.6, margin:'0 0 8px' }}>{s.note}</p>}
          <p style={{ fontFamily:C.sans, fontSize:10, color:C.mut, margin:'0 0 10px' }}>{timeAgo(s.created_at)} · {s.language || 'en'}</p>
          <div style={{ display:'flex', gap:8 }}>
            <Btn small onClick={()=>addSuggestion(s)} disabled={busy===s.id} color={C.mint}>
              {busy===s.id ? 'Adding…' : '＋ Add to map'}
            </Btn>
            <Btn small ghost onClick={()=>rejectSuggestion(s)}>Reject</Btn>
          </div>
          <p style={{ fontFamily:C.sans, fontSize:10, color:C.mut, margin:'8px 0 0', fontStyle:'italic' }}>
            Added as an unverified listing — then use “Facilities” below to set type, services, cost and hours.
          </p>
        </div>
      ))}

      <SectionLabel color={C.sky}>🏥 Facilities — cost, hours & contact</SectionLabel>
      <p style={{ fontFamily:C.sans, fontSize:11, color:C.mut, margin:'-4px 0 10px', lineHeight:1.55 }}>
        Young people asked to see what services cost before they travel. Only fill in what you have confirmed with the
        facility (by phone or visit), and set the “checked on” date. Leave cost blank if unknown — the app then says
        “Cost not confirmed — ask before you go”.
      </p>
      <select value={facCounty} onChange={e=>setFacCounty(e.target.value)} style={{ ...inputStyle, maxWidth:260 }}>
        {[...new Set(facs.map(f => f.county))].sort().map(c => <option key={c} value={c}>{c}</option>)}
      </select>
      {facs.filter(f => f.county === facCounty).map(f => {
        const editing = facEdit && facEdit.id === f.id
        const e = editing ? facEdit : null
        const set = (k) => (ev) => setFacEdit({ ...facEdit, [k]: ev.target.type === 'checkbox' ? ev.target.checked : ev.target.value })
        return (
          <div key={f.id} id={'work-' + f.id} style={{ background:C.card, border:`1px solid ${editing ? C.gold : C.line}`, borderLeft:`3px solid ${C.sky}`,
            borderRadius:12, padding:14, marginBottom:9 }}>
            <div style={{ display:'flex', justifyContent:'space-between', gap:10, alignItems:'flex-start' }}>
              <div>
                <p style={{ fontFamily:C.sans, fontSize:13.5, fontWeight:800, color:C.txt, margin:'0 0 2px' }}>{f.name}{f.active === false ? ' · (hidden)' : ''}</p>
                <p style={{ fontFamily:C.sans, fontSize:11, color:C.mut, margin:0 }}>
                  {f.area || '—'} · {f.cost_level ? `💳 ${f.cost_level}` : '💳 cost unknown'}{f.hours ? ` · 🕘 ${f.hours}` : ''}{f.last_verified ? ` · checked ${f.last_verified}` : ''}
                </p>
              </div>
              {!editing && <Btn small ghost onClick={()=>{ setFacEdit({ ...f, services:(f.services||[]).join(', ') }); scrollToWork(f.id) }}>Edit</Btn>}
            </div>
            {editing && (
              <div style={{ marginTop:10 }}>
                <input style={inputStyle} value={e.name || ''} onChange={set('name')} placeholder="Name"/>
                <input style={inputStyle} value={e.area || ''} onChange={set('area')} placeholder="Area / estate (e.g. Dandora Phase II)"/>
                <select style={inputStyle} value={e.kind || 'public'} onChange={set('kind')}>
                  <option value="public">Public</option><option value="ngo">NGO / Youth</option>
                  <option value="faith">Faith-based</option><option value="private">Private</option>
                </select>
                <input style={inputStyle} value={e.services || ''} onChange={set('services')} placeholder="Services, comma-separated (Family planning, HIV testing, …)"/>
                <select style={inputStyle} value={e.cost_level || ''} onChange={set('cost_level')}>
                  <option value="">Cost — not confirmed</option><option value="free">Free</option>
                  <option value="subsidised">Low cost / subsidised</option><option value="paid">Paid</option><option value="varies">Varies by service</option>
                </select>
                <input style={inputStyle} value={e.cost_note || ''} onChange={set('cost_note')} placeholder="Cost detail (e.g. FP & HIV test free; consultation KES 200)"/>
                <input style={inputStyle} value={e.hours || ''} onChange={set('hours')} placeholder="Hours (e.g. Mon–Fri 8am–5pm; youth corner Sat 9am–1pm)"/>
                <input style={inputStyle} value={e.age_note || ''} onChange={set('age_note')} placeholder="Ages served (e.g. Youth corner 10–24)"/>
                <input style={inputStyle} value={e.phone || ''} onChange={set('phone')} placeholder="Phone"/>
                <label style={{ fontFamily:C.sans, fontSize:11, color:C.mut, display:'block', margin:'2px 0 4px' }}>Details checked on</label>
                <input type="date" style={inputStyle} value={e.last_verified || ''} onChange={set('last_verified')}/>
                <label style={{ fontFamily:C.sans, fontSize:12, color:C.txt, display:'flex', gap:8, alignItems:'center', margin:'4px 0' }}>
                  <input type="checkbox" checked={!!e.verified} onChange={set('verified')}/> Known, established service point
                </label>
                <label style={{ fontFamily:C.sans, fontSize:12, color:C.txt, display:'flex', gap:8, alignItems:'center', margin:'4px 0 10px' }}>
                  <input type="checkbox" checked={e.active !== false} onChange={set('active')}/> Show in the app
                </label>
                <div style={{ display:'flex', gap:8 }}>
                  <Btn small color={C.mint} onClick={saveFacility} disabled={busy===f.id}>{busy===f.id ? 'Saving…' : '✓ Save'}</Btn>
                  <Btn small ghost onClick={()=>setFacEdit(null)}>Cancel</Btn>
                </div>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

// ── UnaDO? desk — approve members' field-activity photos & videos ────────────
const ACT_LABEL = {
  outreach:'📣 Outreach', training:'🎓 Training', advocacy:'✊ Advocacy', service:'🏥 Service delivery',
  dialogue:'🗣 Community dialogue', campaign:'📢 Campaign', other:'✨ Other',
}

function UnadoDesk({ session, onChange }) {
  const [posts, setPosts] = useState([])
  const [signed, setSigned] = useState({})
  const [busy, setBusy] = useState(null)

  const load = async () => {
    const { data } = await sb.from('unado_posts').select('*').eq('status','pending')
      .order('created_at',{ascending:true}).limit(80)
    const list = data || []
    const paths = list.flatMap(p => (p.media||[]).map(m=>m.path)).filter(Boolean)
    const map = {}
    if (paths.length) {
      const { data: urls } = await sb.storage.from('unado').createSignedUrls(paths, 3600)
      ;(urls||[]).forEach(u => { if (u.path && u.signedUrl) map[u.path] = u.signedUrl })
    }
    setSigned(map); setPosts(list); onChange?.()
  }
  useEffect(() => { load() }, [])

  const approve = async (p) => {
    setBusy(p.id)
    const { error } = await sb.from('unado_posts').update({
      status:'approved', approved_at:new Date().toISOString(), approved_by: session?.user?.id || null,
    }).eq('id', p.id)
    if (error) toast(error.message,'red')
    else { toast('✓ Approved — now visible to members','green'); load() }
    setBusy(null)
  }
  const hide = async (p) => {
    setBusy(p.id)
    await sb.from('unado_posts').update({ status:'hidden' }).eq('id', p.id)
    toast('Hidden','gold'); load(); setBusy(null)
  }
  const del = async (p) => {
    if (!confirm('Delete this post permanently?')) return
    setBusy(p.id)
    const paths = (p.media||[]).map(m=>m.path).filter(Boolean)
    if (paths.length) { try { await sb.storage.from('unado').remove(paths) } catch {} }
    const { error } = await sb.from('unado_posts').delete().eq('id', p.id)
    if (error) toast(error.message,'red'); else { toast('Deleted','gold'); load() }
    setBusy(null)
  }

  return (
    <div>
      <p style={{ fontFamily:C.sans, fontSize:11.5, color:C.mut, margin:'0 0 14px', lineHeight:1.6 }}>
        Photos and videos members submitted from the field. Approved posts become visible to all
        signed-in members in the UnaDO? tab; nothing appears until you approve it.
      </p>
      <SectionLabel color={C.lilac}>📸 Pending posts ({posts.length})</SectionLabel>
      {posts.length === 0 && <p style={{ fontFamily:C.sans, fontSize:12, color:C.mut, fontStyle:'italic' }}>Queue empty — nothing waiting for review. 🎉</p>}
      {posts.map(p => (
        <div key={p.id} style={{ background:C.card, border:`1px solid ${C.line}`, borderLeft:`3px solid ${C.lilac}`,
          borderRadius:12, padding:14, marginBottom:10 }}>
          <div style={{ display:'flex', gap:8, flexWrap:'wrap', marginBottom:8 }}>
            {(p.media||[]).map((m,i) => {
              const url = signed[m.path]
              if (!url) return null
              return m.kind === 'video'
                ? <video key={i} src={url} controls style={{ width:160, height:160, objectFit:'cover', borderRadius:8, background:'#000' }}/>
                : <img key={i} src={url} alt="" loading="lazy" style={{ width:160, height:160, objectFit:'cover', borderRadius:8 }}/>
            })}
          </div>
          {p.activity_type && (
            <span style={{ fontFamily:C.sans, fontSize:9.5, fontWeight:800, color:C.lilac,
              border:`1px solid ${C.lilac}`, borderRadius:5, padding:'1px 7px' }}>{ACT_LABEL[p.activity_type] || p.activity_type}</span>
          )}
          <p style={{ fontFamily:C.sans, fontSize:14, fontWeight:800, color:C.txt, margin:'8px 0 4px', lineHeight:1.4 }}>{p.caption}</p>
          {p.description && <p style={{ fontFamily:C.sans, fontSize:12.5, color:C.mut, margin:'0 0 6px', lineHeight:1.6 }}>{p.description}</p>}
          <p style={{ fontFamily:C.sans, fontSize:10.5, color:C.mut, margin:'0 0 10px' }}>
            {p.author_name || 'A member'}{p.org_name ? ` · ${p.org_name}` : ''}{p.location ? ` · ${p.location}` : ''} · {timeAgo(p.created_at)}
          </p>
          <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
            <Btn small onClick={()=>approve(p)} disabled={busy===p.id} color={C.mint}>{busy===p.id ? 'Working…' : '✓ Approve'}</Btn>
            <Btn small ghost onClick={()=>hide(p)}>🚫 Hide</Btn>
            <Btn small ghost color={C.coral} onClick={()=>del(p)}>🗑 Delete</Btn>
          </div>
        </div>
      ))}
    </div>
  )
}

// ── Resource submissions desk — approve members' resource uploads ────────────
// Fast link chip for admin submission review. The old version fetched a
// third-party page SCREENSHOT (WordPress mShots) which was slow and often rendered
// grey/raw — "naked code that takes forever". A submission's own fields (title,
// type, org, deadline, description) already tell the admin what it is; this just
// gives a clean, instant "open the source" affordance showing the domain.
function LinkPreview({ url, color, label }) {
  if (!url) return null
  let host = url
  try { host = new URL(url.startsWith('http') ? url : 'https://' + url).hostname.replace(/^www\./, '') } catch {}
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" title={url}
      style={{ display:'inline-flex', alignItems:'center', gap:7, marginTop:4, maxWidth:'100%',
        fontFamily:C.sans, fontSize:11.5, fontWeight:800, color, textDecoration:'none',
        border:`1px solid ${color}55`, background:`${color}0f`, borderRadius:9, padding:'6px 11px' }}>
      <span aria-hidden>🔗</span>
      <span style={{ overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', minWidth:0 }}>{label || 'Open source'} · {host}</span>
      <span aria-hidden>↗</span>
    </a>
  )
}

// ── Opportunity triage (shared by the Submissions desk and the admin badge) ──
const OPP_KENYA = ['kenya','kenyan','east africa','eastern africa','nairobi','mombasa','kisumu','nakuru','eldoret']
const OPP_OTHER = ['nigeria','ghana','south africa','southern africa','west africa','central africa','north africa','egypt','ethiopia','uganda','tanzania','rwanda','burundi','south sudan','somalia','sudan','zimbabwe','zambia','malawi','mozambique','angola','cameroon','senegal','mali','niger','morocco','tunisia','algeria','gambia','liberia','sierra leone','guinea','ivory coast','cote d','togo','benin','burkina','chad','congo','drc','gabon','madagascar','namibia','botswana','lesotho','eswatini','swaziland','mauritius','seychelles','djibouti','eritrea','comoros','cape verde','mauritania','india','pakistan','bangladesh','nepal','sri lanka','philippines','indonesia','vietnam','cambodia','myanmar','thailand','china','laos','mongolia','kazakhstan','uzbekistan','kyrgyz','tajikistan','brazil','mexico','colombia','peru','argentina','bolivia','ecuador','venezuela','guatemala','honduras','haiti','jamaica','trinidad','dominican','ukraine','moldova','georgia','armenia','azerbaijan','belarus','serbia','kosovo','albania','bosnia','croatia','romania','bulgaria','turkey','turkiye','syria','yemen','iraq','iran','afghanistan','palestine','lebanon','jordan','oman','kuwait','bahrain','qatar','saudi','uae','emirates','canada','australia','united states','usa','united kingdom','new zealand','japan','singapore','south korea','ireland','germany','france','italy','spain','netherlands','sweden','norway','switzerland','fiji','papua','timor','asia','europe','european','caribbean','pacific','latin america','mena','middle east','south asia','southeast asia','balkans','sahel']
const OPP_TLD = /\.(gm|ng|za|gh|ug|tz|rw|et|zm|zw|mw|mz|ao|cm|sn|ml|ne|ma|tn|dz|lr|sl|gn|ci|tg|bj|bf|td|cg|cd|ga|mg|na|bw|ls|sz|mu|sc|dj|er|km|cv|mr|in|pk|bd|np|ph|id|vn|au|ca|us|uk|nz|jp|sg)\b/
const OPP_SIGNAL = ['call for','grant','fund','fellowship','scholarship','apply','proposal','award','opportunit','vacancy','consultanc','deadline','inviting','nominations open','expression of interest','request for','submissions open','open for applications','cash prize']
const OPP_JUNK = /\btop \d+|\b\d+ best|\bbest \d+|\b\d+ (grant|funding|fellowship|opportunit)|roundup|list of|^how to |how to (get|access|apply|find|win|secure)/
// Only opportunities closing on/after this date count as time-viable.
const OPP_MIN = new Date('2026-09-01T00:00:00Z').getTime()
// Genuine SRHR / GBV topics only. Deliberately NOT 'youth'/'fellowship'/'scholarship'
// (those are opportunity *types*, handled by OPP_SIGNAL) nor bare 'women'/'girls' —
// they were waving through youth contests, journalism fellowships and climate funds.
const OPP_CORE = ['reproductive','sexual health','sexual and reproductive','srhr','family planning','contracept','maternal','abortion','hiv','hpv','sti','adolescent health','adolescent sexual','teen pregnancy','teenage pregnancy','menstrual','gender-based violence','gender based violence','gbv','femicide','sexual violence','sexual assault','rape','defilement','domestic violence','harassment','gender equality','gender justice',"women's rights","women’s rights","girls' rights",'girl child','women empowerment','fgm','female genital','child marriage','early marriage','patriarch','masculinit','disinformation','online violence','reproductive rights','bodily autonomy','sexuality education']
const oppRelevant = (o) => {
  const s = `${o.title||''} ${o.org||''} ${o.description||''}`.toLowerCase()
  // Geo: Kenya/East-Africa explicit wins; a specific OTHER country/region excludes;
  // global / pan-African / no-geography keeps. (Bare "africa" is NOT a keeper — it
  // was matching "south/west/southern africa".)
  const geoOK = OPP_KENYA.some(k=>s.includes(k)) ? true : (!OPP_OTHER.some(k=>s.includes(k)) && !OPP_TLD.test(s))
  // Stale: a past year (2010-2024) in the text with no 2025-2029 present => old cohort.
  const stale = /\b20(1\d|2[0-4])\b/.test(s) && !/\b202[5-9]\b/.test(s)
  // Time-viable: a dated call must close on/after the OPP_MIN cutoff (1 Sep 2026);
  // undated (rolling / ongoing) calls stay in. Past-deadline calls drop out.
  const current = (!o.deadline || new Date(o.deadline).getTime() >= OPP_MIN) && !stale
  const onTopic = OPP_CORE.some(k=>s.includes(k))
  // Must read as a real opportunity (grant/fellowship/call…), not a news article or listicle.
  const isOpp = OPP_SIGNAL.some(k=>s.includes(k)) && !OPP_JUNK.test(s)
  return geoOK && current && onTopic && isOpp
}
const oppKey = (t) => (t || '').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 70)

// Split pending opportunities into: relevant (needs a decision), hidden
// (off-region / expired / off-topic) and dupes (repeat of another pending item
// or of one already rejected). Only `relevant` is counted on the admin badge.
function triageOpps(opps, rejectedKeys) {
  const seen = new Set(), uniq = [], dupes = []
  for (const o of opps) {
    const k = oppKey(o.title)
    if (!k || seen.has(k) || rejectedKeys.has(k) || rejectedKeys.has((o.link || '').trim().toLowerCase())) { dupes.push(o); continue }
    seen.add(k); uniq.push(o)
  }
  return { uniq, dupes, relevant: uniq.filter(oppRelevant), hidden: uniq.filter(o => !oppRelevant(o)) }
}
const rejectedOppKeys = (rows) => new Set((rows || []).flatMap(o => [oppKey(o.title), (o.link || '').trim().toLowerCase()].filter(Boolean)))

function ResourceDesk({ onChange }) {
  const [pending, setPending] = useState([])
  const [reqs, setReqs] = useState([])
  const [opps, setOpps] = useState([])
  const [showHiddenOpps, setShowHiddenOpps] = useState(false)
  const [evs, setEvs] = useState([])
  const [autoPub, setAutoPub] = useState([])   // recent member uploads (they publish instantly) — spot-check lane
  const [busy, setBusy] = useState(null)
  const [openSec, setOpenSec] = usePersisted('resources.openSec', 'resources')   // accordion: one section open at a time
  const [notify, setNotify] = useState(null)            // { item, itemType } → match & notify modal after approval
  const [q, setQ] = usePersisted('resources.q', '')                        // search across the queues
  const [rejectedKeys, setRejectedKeys] = useState(new Set()) // titles/links already rejected → hide re-scanned dupes
  const [oppEdit, setOppEdit] = usePersisted('resources.oppEdit', null)                // draft being edited: { id, kind, org, deadline, amount, eligibility, link }
  const load = () => {
    sb.from('resources').select('*').eq('status','pending').order('created_at',{ascending:true})
      .then(({data}) => { setPending(data || []); onChange?.() })
    sb.from('resources').select('*').eq('status','approved').not('submitted_by','is',null).order('created_at',{ascending:false}).limit(50)
      .then(({data}) => setAutoPub(data || []))
    sb.from('resource_requests').select('*').eq('status','pending').order('created_at',{ascending:true})
      .then(({data}) => setReqs(data || []))
    sb.from('opportunities').select('*').eq('status','pending').order('created_at',{ascending:true})
      .then(({data}) => setOpps(data || []))
    // Remember what has already been rejected so re-scanned duplicates never resurface.
    sb.from('opportunities').select('title,link').eq('status','rejected').limit(1000)
      .then(({data}) => setRejectedKeys(rejectedOppKeys(data)))
    sb.from('events').select('*').eq('status','pending').order('event_date',{ascending:true})
      .then(({data}) => setEvs(data || []))
  }
  useEffect(() => { load() }, [])
  // Deep-link from the Pulse activity feed: the hash carries the submission title
  // (#admin/resources/<title>). Prefill the search and jump the accordion to the
  // queue that actually holds it, so an admin lands straight on that card.
  const focusTitle = () => { const m = (typeof window!=='undefined'?window.location.hash:'').match(/#admin\/[a-z]+\/(.+)$/); return m ? decodeURIComponent(m[1]) : '' }
  useEffect(() => {
    const f = focusTitle(); if (!f) return
    setQ(f)
    const lf = f.toLowerCase(), has = (arr) => arr.some(x => (x.title||'').toLowerCase().includes(lf))
    setOpenSec(has(opps) ? 'opps' : has(evs) ? 'evs' : 'resources')
  }, [pending, opps, evs])
  useEffect(() => {
    const onH = () => { const f = focusTitle(); if (f) setQ(f) }
    window.addEventListener('hashchange', onH); return () => window.removeEventListener('hashchange', onH)
  }, [])
  const decideEvent = async (e, approve) => {
    setBusy(e.id)
    if (approve) {
      const { error } = await sb.from('events').update({ status:'approved' }).eq('id', e.id)
      if (error) toast(error.message,'red')
      else {
        toast('✓ Published to the Events calendar','green'); load(); onChange?.()
        setNotify({ item:{ ...e, status:'approved' }, itemType:'event' })
        // notify members who opted in (fire-and-forget; ignore if push not set up)
        sb.functions.invoke('send-push', { body: { title:'📅 New event', body: e.title, url:'/#event/'+e.id, tag:'event-'+e.id, group:'hub_members' } }).catch(()=>{})
      }
    } else {
      if (!confirm(`Reject "${e.title}"?`)) { setBusy(null); return }
      const { error } = await sb.from('events').delete().eq('id', e.id)
      if (error) toast(error.message,'red'); else { toast('Rejected','gold'); load(); onChange?.() }
    }
    setBusy(null)
  }
  const decideOpp = async (o, approve) => {
    setBusy(o.id)
    if (approve) {
      const { error } = await sb.from('opportunities').update({ status:'approved' }).eq('id', o.id)
      if (error) toast(error.message,'red')
      else {
        toast('✓ Published to the Opportunity Desk','green'); load()
        setNotify({ item:{ ...o, status:'approved' }, itemType:'opportunity' })
        // Ping opted-in members — new opportunity on the Pulse.
        notifyMembers({ title:'🎯 New opportunity', body:o.title, url:'/#exchange', tag:'opp-'+o.id })
      }
    } else {
      if (!confirm(`Reject "${o.title}"?`)) { setBusy(null); return }
      // Mark rejected (don't delete) so the auto-scanner can't re-add it as "new".
      const { error } = await sb.from('opportunities').update({ status:'rejected' }).eq('id', o.id)
      if (error) toast(error.message,'red'); else { toast('Rejected — it won’t come back','gold'); load() }
    }
    setBusy(null)
  }
  const decideReq = async (rq, status) => {
    setBusy(rq.id)
    const { error } = await sb.from('resource_requests').update({ status, decided_at: new Date().toISOString() }).eq('id', rq.id)
    if (error) toast(error.message,'red'); else { toast(status==='approved'?'✓ Access granted':'Denied', status==='approved'?'green':'gold'); load() }
    setBusy(null)
  }
  // Pull an auto-published resource back into the manual queue (spot-check lane).
  const unpublish = async (r) => {
    setBusy(r.id)
    const { error } = await sb.from('resources').update({ status:'pending', auto_approved:false }).eq('id', r.id)
    if (error) toast(error.message,'red'); else { toast('Pulled back for review','gold'); load(); onChange?.() }
    setBusy(null)
  }
  const approve = async (r) => {
    setBusy(r.id)
    const { error } = await sb.from('resources').update({ status:'approved' }).eq('id', r.id)
    if (error) toast(error.message,'red')
    else {
      toast('✓ Published to the Exchange','green'); load()
      setNotify({ item:{ ...r, status:'approved' }, itemType:'resource' })
      // Ping members who opted into notifications — new resource on the Pulse.
      notifyMembers({ title:'📚 New resource', body:r.title, url:'/#exchange', tag:'res-'+r.id })
    }
    setBusy(null)
  }
  const reject = async (r) => {
    if (!confirm(`Remove "${r.title}"? This deletes it and its file.`)) return
    setBusy(r.id)
    const { error } = await sb.from('resources').delete().eq('id', r.id)
    if (error) toast(error.message,'red')
    else {
      if (r.file_path) sb.storage.from('resources').remove([r.file_path]).catch(()=>{})   // drop the stored file too
      toast('Removed','gold'); load()
    }
    setBusy(null)
  }
  // ── Opportunity queue triage: hide off-region / expired / off-topic pending
  //    submissions so only the relevant ones (Kenya + current + SRHR) need review.
  // Derive the Mazingira-style preview facts (region · funding · type) from the
  // opportunity's free text — the scanner doesn't store these as columns.
  const REGION_OF = (s) => {
    if (OPP_KENYA.some(k=>s.includes(k))) return 'Kenya / East Africa'
    if (/pan-?african|across africa|sub-saharan|african union|africa-wide|continent-wide/.test(s)) return 'Pan-African'
    if (/global|worldwide|international|any country|all countries|any nationality/.test(s)) return 'Global · Kenya-eligible'
    return 'Open / unspecified'
  }
  const FUNDING_OF = (s) => {
    const m = s.match(/(?:us\$|usd|kes|ksh|€|£|eur|gbp|\$)\s?\d[\d,.]*\s?(?:k|m|million|thousand)?(?:\s?[–-]\s?(?:us\$|usd|kes|ksh|€|£|\$)?\s?\d[\d,.]*\s?(?:k|m|million|thousand)?)?/i)
    if (m) return m[0].replace(/\s+/g,' ').toUpperCase().replace('KSH','KES')
    if (/fully[- ]funded|full funding/.test(s)) return 'Fully funded'
    if (/travel (grant|support|stipend)|stipend|honorarium|cash prize|seed fund/.test(s)) return 'Stipend / prize'
    return null
  }
  const FTYPE_OF = (o, s) => {
    const t = `${o.kind||''} ${s}`.toLowerCase()
    if (/fellowship/.test(t)) return 'Fellowship'
    if (/scholarship/.test(t)) return 'Scholarship'
    if (/consultanc|\brfp\b|request for proposal|tender/.test(t)) return 'Consultancy / RFP'
    if (/accelerator|incubat/.test(t)) return 'Accelerator'
    if (/grant|\bfund\b|funding/.test(t)) return 'Grant'
    if (/award|prize/.test(t)) return 'Award'
    if (/vacancy|\bjob\b|position|recruit/.test(t)) return 'Job'
    return o.kind || 'Opportunity'
  }
  const oppFacts = (o) => {
    const s = `${o.title||''} ${o.org||''} ${o.description||''}`.toLowerCase()
    return { region: REGION_OF(s), funding: FUNDING_OF(s), ftype: FTYPE_OF(o, s) }
  }
  // Same structured-preview treatment for resource documents: subject · geography ·
  // currency (how recent) · relevance — derived from the document's own text.
  const RES_SUBJECT = (s) => {
    if (/gbv|gender-based|gender based|femicide|sexual violence|\brape\b|defilement|domestic violence|harassment/.test(s)) return 'GBV / violence'
    if (/\bhiv\b|\bsti\b|\bhpv\b/.test(s)) return 'HIV / STIs'
    if (/family planning|contracept/.test(s)) return 'Family planning'
    if (/maternal/.test(s)) return 'Maternal health'
    if (/fgm|female genital|child marriage|early marriage/.test(s)) return 'Harmful practices'
    if (/abortion|reproductive rights|bodily autonomy/.test(s)) return 'Reproductive rights'
    if (/adolescent|teen|youth|sexuality education|\bcse\b/.test(s)) return 'Adolescent SRHR'
    if (/disinformation|online violence|misinformation/.test(s)) return 'Disinformation'
    if (/reproductive|sexual health|srhr/.test(s)) return 'SRHR (general)'
    return null
  }
  const RES_CURRENCY = (s, created) => {
    const years = (s.match(/\b20(1\d|2\d)\b/g) || []).map(Number)
    const y = years.length ? Math.max(...years) : null
    if (y) return y >= 2025 ? `Current · ${y}` : `Older · ${y}`
    return created ? 'Undated' : null
  }
  const resFacts = (r) => {
    const s = `${r.title||''} ${r.source_org||''} ${r.type||''} ${r.description||''}`.toLowerCase()
    return { subject: RES_SUBJECT(s), geography: REGION_OF(s), currency: RES_CURRENCY(s, r.created_at),
      relevant: OPP_CORE.some(k => s.includes(k)) }
  }
  // Admin edits the structured fields on the review card, then Save persists them.
  const startOppEdit = (o) => setOppEdit({ id:o.id, kind:o.kind||'', org:o.org||'', deadline:o.deadline||'',
    amount:o.amount||'', eligibility:o.eligibility||'', link:o.link||'' })
  const saveOppEdit = async () => {
    if (!oppEdit) return
    setBusy(oppEdit.id)
    const { id, ...fields } = oppEdit
    const patch = Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, (v || '').trim() || null]))
    const { error } = await sb.from('opportunities').update(patch).eq('id', id)
    if (error) toast(error.message, 'red'); else { toast('Opportunity updated', 'green'); setOppEdit(null); load() }
    setBusy(null)
  }
  // De-dupe repeated submissions (the scanner stores the same call more than once) by
  // normalised title, then split into the relevant queue vs the hidden pile.
  const { uniq: oppsUniq, dupes: oppsDupes, relevant: oppsRelevant, hidden: oppsHidden } = triageOpps(opps, rejectedKeys)
  const oppsClearable = [...oppsHidden, ...oppsDupes]
  // ── Search across the queues (title / org / submitter / description) ──
  const ql = q.trim().toLowerCase()
  const mQ = (...parts) => !ql || parts.filter(Boolean).join(' · ').toLowerCase().includes(ql)
  const fRes  = pending.filter(r => mQ(r.title, r.type, r.source_org, r.submitter_name, r.description))
  const fOpps = (showHiddenOpps ? oppsUniq : oppsRelevant).filter(o => mQ(o.title, o.kind, o.org, o.submitter_name, o.description))
  const fEvs  = evs.filter(e => mQ(e.title, e.event_type, e.location, e.submitter_name, e.description))
  const bulkRejectHiddenOpps = async () => {
    if (!oppsClearable.length) return
    if (!confirm(`Reject ${oppsClearable.length} hidden submission(s) (off-region / expired / off-topic or duplicates)? They’re marked rejected and won’t be re-added.`)) return
    setBusy('bulk')
    const { error } = await sb.from('opportunities').update({ status:'rejected' }).in('id', oppsClearable.map(o=>o.id))
    if (error) toast(error.message,'red'); else { toast(`Cleared ${oppsClearable.length} hidden`,'gold'); load() }
    setBusy(null)
  }

  // One-tap: ask the scanner to AI-fill funder / amount / eligibility on existing
  // thin opportunities (the old "Google News"-as-funder rows), then reload.
  const reenrichOpps = async () => {
    setBusy('reenrich')
    const { data, error } = await sb.functions.invoke('opportunity-scanner', { body: { reenrich: true } })
    if (error) toast(error.message || 'Re-enrich failed', 'red')
    else { const n = data?.updated ?? 0; toast(n ? `✨ Enriched ${n} opportunit${n===1?'y':'ies'}` : 'Nothing needed enriching', n ? 'green' : 'gold'); load() }
    setBusy(null)
  }

  const total = pending.length + reqs.length + oppsRelevant.length + evs.length
  const secProps = { openSec, setOpenSec }

  return (
    <div>
      <p style={{ fontFamily:C.sans, fontSize:11.5, color:C.mut, margin:'0 0 14px', lineHeight:1.6 }}>
        Everything members submit — resources, opportunities and events — lands here first. Nothing goes live until you approve it.
        {total === 0 ? ' Every queue is clear right now. 🎉' : ` ${total} item${total===1?'':'s'} waiting — tap a section to review.`}
      </p>

      <div style={{ position:'relative', marginBottom:14 }}>
        <span style={{ position:'absolute', left:12, top:'50%', transform:'translateY(-50%)', fontSize:13, color:C.mut }} aria-hidden>🔎</span>
        <input value={q} onChange={e=>setQ(e.target.value)}
          placeholder="Search submissions — title, org, member…"
          style={{ ...inputStyle, marginBottom:0, paddingLeft:34, paddingRight:q ? 34 : 12 }}/>
        {q && (
          <button onClick={()=>setQ('')} aria-label="Clear search"
            style={{ position:'absolute', right:8, top:'50%', transform:'translateY(-50%)', background:'none', border:'none', cursor:'pointer', color:C.mut, fontSize:15, lineHeight:1 }}>×</button>
        )}
        {ql && <p style={{ fontFamily:C.sans, fontSize:10.5, color:C.mut, margin:'6px 2px 0' }}>
          {fRes.length + fOpps.length + fEvs.length} match{(fRes.length + fOpps.length + fEvs.length)===1?'':'es'} across resources, opportunities & events.
        </p>}
      </div>

      <Section id="resources" color={C.sky} icon="📚" label="Resource submissions" count={pending.length} {...secProps}>
        {fRes.map(r => (
          <div key={r.id} style={cardS(C.sky)}>
            <p style={ttlS}>{r.title}{r.is_restricted ? ' · 🔐' : ''}</p>
            <p style={metaS}>by {r.submitter_name || 'a member'} · {timeAgo(r.created_at)}{typeof r.auto_score==='number' ? ` · score ${r.auto_score}` : ''}</p>
            {r.description && <p style={descS}>{r.description}</p>}
            <FactCard color={C.sky}
              chips={[{k:'Type',v:r.type||'Document',c:C.sky},{k:'Source',v:r.source_org,c:C.lilac},{k:'Access',v:r.is_restricted?'Restricted':null,c:C.coral}]}
              url={r.file_path ? null : r.file_url} urlLabel="Open source"/>
            {r.file_path &&
              <button onClick={async()=>{ const {data,error}=await sb.storage.from('resources').createSignedUrl(r.file_path,60); if(error||!data?.signedUrl){toast('Could not open file','red');return} window.open(data.signedUrl,'_blank','noopener') }}
                style={{ ...linkS(C.sky), background:'none', border:'none', cursor:'pointer', padding:0, marginTop:8, display:'inline-block' }}>Preview file ↗</button>}
            <div style={{ display:'flex', gap:8, marginTop:10 }}>
              <Btn small color={C.mint} onClick={()=>approve(r)} disabled={busy===r.id}>{busy===r.id ? '…' : '✓ Approve'}</Btn>
              <Btn small ghost color={C.coral} onClick={()=>reject(r)} disabled={busy===r.id}>✕ Reject</Btn>
            </div>
          </div>
        ))}
      </Section>

      <Section id="autopub" color={C.mint} icon="📤" label="Member uploads — spot-check" count={autoPub.length} {...secProps}>
        <p style={{ fontFamily:C.sans, fontSize:11, color:C.mut, margin:'0 0 10px', lineHeight:1.5 }}>
          Members' uploads publish straight away (max 10 per member per week). Skim the latest — <strong>Remove</strong> deletes one, <strong>Pull back</strong> hides it in the review queue.
        </p>
        {autoPub.length === 0 && <p style={{ fontFamily:C.sans, fontSize:12, color:C.mut, fontStyle:'italic' }}>No member uploads yet.</p>}
        {autoPub.map(r => (
          <div key={r.id} style={cardS(C.mint)}>
            <p style={ttlS}>{r.title}{r.is_restricted ? ' · 🔐' : ''}</p>
            <p style={metaS}>by {r.submitter_name || 'a member'} · {timeAgo(r.created_at)}{typeof r.auto_score==='number' ? ` · score ${r.auto_score}` : ''}</p>
            {r.description && <p style={descS}>{r.description}</p>}
            <FactCard color={C.mint}
              chips={[{k:'Type',v:r.type||'Document',c:C.sky},{k:'Source',v:r.source_org,c:C.lilac},{k:'Score',v:typeof r.auto_score==='number'?String(r.auto_score):null,c:C.mint}]}
              url={r.file_path ? null : r.file_url} urlLabel="Open source"/>
            <div style={{ display:'flex', gap:8, marginTop:10 }}>
              <NotifyButton item={r} itemType="resource"/>
              <Btn small ghost color={C.coral} onClick={()=>reject(r)} disabled={busy===r.id}>🗑 Remove</Btn>
              <Btn small ghost color={C.gold} onClick={()=>unpublish(r)} disabled={busy===r.id}>{busy===r.id ? '…' : '↩ Pull back for review'}</Btn>
            </div>
          </div>
        ))}
      </Section>

      <Section id="reqs" color={C.coral} icon="🔐" label="Download access requests" count={reqs.length} {...secProps}>
        {reqs.map(rq => (
          <div key={rq.id} style={cardS(C.coral)}>
            <p style={ttlS}>{rq.resource_title || 'Resource'}</p>
            <p style={metaS}>{rq.requester_name || 'A member'}{rq.org ? ` · ${rq.org}` : ''} · {timeAgo(rq.created_at)}</p>
            {rq.reason && <p style={descS}>“{rq.reason}”</p>}
            <div style={{ display:'flex', gap:8 }}>
              <Btn small color={C.mint} onClick={()=>decideReq(rq,'approved')} disabled={busy===rq.id}>{busy===rq.id ? '…' : '✓ Grant access'}</Btn>
              <Btn small ghost color={C.coral} onClick={()=>decideReq(rq,'denied')} disabled={busy===rq.id}>✕ Deny</Btn>
            </div>
          </div>
        ))}
      </Section>

      <Section id="opps" color={C.lilac} icon="🎯" label="Opportunity submissions" count={oppsRelevant.length} {...secProps}>
        <div style={{ display:'flex', alignItems:'center', gap:10, flexWrap:'wrap', marginBottom:12 }}>
          <Btn small ghost color={C.gold} onClick={reenrichOpps} disabled={busy==='reenrich'}>
            {busy==='reenrich' ? 'Enriching…' : '✨ Re-enrich existing'}
          </Btn>
          <span style={{ fontFamily:C.sans, fontSize:10.5, color:C.mut }}>Fills funder / amount / eligibility on older thin rows via AI.</span>
        </div>
        {oppsClearable.length > 0 && (
          <div style={{ display:'flex', alignItems:'center', gap:10, flexWrap:'wrap', marginBottom:12, padding:'8px 12px', background:'#f6f0fa', borderRadius:8 }}>
            <span style={{ fontFamily:C.sans, fontSize:12, color:C.mut }}>
              {oppsClearable.length} hidden{oppsHidden.length ? ` · ${oppsHidden.length} off-region / expired / off-topic` : ''}{oppsDupes.length ? ` · ${oppsDupes.length} duplicate${oppsDupes.length === 1 ? '' : 's'}` : ''}
            </span>
            <Btn small ghost color={C.coral} onClick={bulkRejectHiddenOpps} disabled={busy==='bulk'}>{busy==='bulk' ? '...' : 'Reject all ' + oppsClearable.length}</Btn>
            <Btn small ghost color={C.lilac} onClick={()=>setShowHiddenOpps(v=>!v)}>{showHiddenOpps ? 'Hide them' : 'Show them'}</Btn>
          </div>
        )}
        {fOpps.map(o => (
          <div key={o.id} style={cardS(C.lilac)}>
            <p style={ttlS}>{o.title}</p>
            <p style={metaS}>by {o.submitter_name || 'a member'} · {timeAgo(o.created_at)}</p>
            {o.description && <p style={descS}>{o.description}</p>}
            {oppEdit && oppEdit.id === o.id ? (
              // ── Edit the structured fields (like Mazingira's opportunity editor) ──
              <div style={{ marginTop:8, padding:'12px', background:C.card2, border:`1px solid ${C.line}`, borderRadius:8 }}>
                {[
                  ['kind', 'Type', 'Grant · Fellowship · Scholarship · Job…'],
                  ['org', 'Funder / host', 'e.g. Ford Foundation'],
                  ['deadline', 'Deadline', 'YYYY-MM-DD or Rolling'],
                  ['amount', 'Amount', 'e.g. USD 25,000 or Fully funded'],
                  ['eligibility', 'Eligibility', 'Who can apply — Kenya / East Africa / Global'],
                  ['link', 'Official link', 'https://…'],
                ].map(([key, label, ph]) => (
                  <label key={key} style={{ display:'block', marginBottom:8 }}>
                    <span style={{ fontFamily:C.sans, fontSize:10.5, fontWeight:800, color:C.mut, textTransform:'uppercase', letterSpacing:'.04em' }}>{label}</span>
                    <input value={oppEdit[key]} placeholder={ph}
                      onChange={e => setOppEdit(d => ({ ...d, [key]: e.target.value }))}
                      style={{ ...inputStyle, marginTop:3, marginBottom:0 }}/>
                  </label>
                ))}
                <div style={{ display:'flex', gap:8, marginTop:4 }}>
                  <Btn small color={C.mint} onClick={saveOppEdit} disabled={busy===o.id}>{busy===o.id ? '…' : '💾 Save'}</Btn>
                  <Btn small ghost color={C.mut} onClick={()=>setOppEdit(null)}>Cancel</Btn>
                </div>
              </div>
            ) : (() => {
              const f = oppFacts(o)
              // Mazingira-style structured preview: labelled rows the admin can vet at a
              // glance (Type · Deadline · Amount · Funder/host · Eligibility) + the call link.
              const rows = [
                ['Type', f.ftype],
                ['Deadline', o.deadline],
                ['Amount', o.amount || f.funding],           // real column first, else derived
                ['Funder / host', o.org],
                ['Eligibility', o.eligibility || f.region],  // real column first, else derived
              ].filter(([, v]) => v)
              return (
                <div style={{ marginTop:8, padding:'10px 12px', background:`${C.mint}12`, border:`1px solid ${C.line}`,
                  borderRadius:8, fontFamily:C.sans, fontSize:12, lineHeight:1.6, color:C.txt }}>
                  {rows.map(([k, v], i) => (
                    <div key={k} style={{ marginTop: i === 0 ? 0 : 3 }}>
                      <b style={{ fontWeight:800 }}>{k}:</b> {v}
                    </div>
                  ))}
                  {o.link
                    ? <div style={{ marginTop:9 }}>
                        <a href={o.link} target="_blank" rel="noopener noreferrer"
                          style={{ display:'inline-block', fontFamily:C.sans, fontSize:11.5, fontWeight:800, textDecoration:'none',
                            color:'#fff', background:C.lilac, borderRadius:8, padding:'7px 13px' }}>Open the official call ↗</a>
                      </div>
                    : <div style={{ marginTop:7, fontSize:11, color:C.mut, fontStyle:'italic' }}>No official link — verify before accepting.</div>}
                </div>
              )
            })()}
            {(!oppEdit || oppEdit.id !== o.id) && (
              <div style={{ display:'flex', gap:8, marginTop:10 }}>
                <Btn small color={C.mint} onClick={()=>decideOpp(o,true)} disabled={busy===o.id}>{busy===o.id ? '…' : '✓ Approve'}</Btn>
                <Btn small ghost color={C.lilac} onClick={()=>startOppEdit(o)} disabled={busy===o.id}>✏️ Edit</Btn>
                <Btn small ghost color={C.coral} onClick={()=>decideOpp(o,false)} disabled={busy===o.id}>✕ Reject</Btn>
              </div>
            )}
          </div>
        ))}
      </Section>

      <Section id="evs" color={C.mint} icon="📅" label="Event submissions" count={evs.length} {...secProps}>
        {fEvs.map(e => (
          <div key={e.id} style={cardS(C.mint)}>
            <p style={ttlS}>{e.title}</p>
            <p style={metaS}>by {e.submitter_name || 'a member'} · {timeAgo(e.created_at)}</p>
            {e.description && <p style={descS}>{e.description}</p>}
            <FactCard color={C.mint}
              chips={[
                {k:'Type',v:e.event_type||'Event',c:C.mint},
                {k:'When',v:e.event_date ? `${e.event_date}${e.end_date && e.end_date !== e.event_date ? `–${e.end_date}` : ''}${e.start_time ? ` · ${String(e.start_time).slice(0,5)}` : ''}` : null,c:C.coral},
                {k:'Where',v:e.is_virtual ? '🌐 Online' : e.location,c:C.sky},
              ]}
              url={e.link} urlLabel="Registration link"/>
            <div style={{ display:'flex', gap:8, marginTop:10 }}>
              <Btn small color={C.mint} onClick={()=>decideEvent(e,true)} disabled={busy===e.id}>{busy===e.id ? '…' : '✓ Approve'}</Btn>
              <Btn small ghost color={C.coral} onClick={()=>decideEvent(e,false)} disabled={busy===e.id}>✕ Reject</Btn>
            </div>
          </div>
        ))}
      </Section>


      {notify && <MatchNotifyModal item={notify.item} itemType={notify.itemType} onClose={() => setNotify(null)} />}
    </div>
  )
}

// Collapsible queue section for the submissions desk (one open at a time)
function Section({ id, color, icon, label, count, children, openSec, setOpenSec }) {
  const open = openSec === id
  return (
    <div style={{ border:`1px solid ${C.line}`, borderRadius:12, marginBottom:10, overflow:'hidden' }}>
      <button onClick={() => setOpenSec(open ? null : id)}
        aria-expanded={open}
        style={{ width:'100%', display:'flex', alignItems:'center', gap:10, textAlign:'left', cursor:'pointer',
          background: open ? C.card2 : C.card, border:'none', borderLeft:`3px solid ${color}`, padding:'13px 14px' }}>
        <span style={{ fontSize:15, flexShrink:0 }}>{icon}</span>
        <span style={{ fontFamily:C.sans, fontSize:13, fontWeight:800, color:C.txt, flex:1 }}>{label}</span>
        <span style={{ fontFamily:C.sans, fontSize:10.5, fontWeight:800, color:'#fff', borderRadius:20,
          padding:'1px 9px', background: count > 0 ? color : C.line, minWidth:18, textAlign:'center' }}>{count}</span>
        <span style={{ color:C.mut, fontSize:11, transform: open ? 'rotate(180deg)' : 'none', transition:'transform .15s' }}>▾</span>
      </button>
      {open && (
        <div style={{ padding:'12px 14px 4px' }}>
          {count === 0
            ? <p style={{ fontFamily:C.sans, fontSize:12, color:C.mut, fontStyle:'italic', margin:'0 0 10px' }}>Nothing waiting here.</p>
            : children}
        </div>
      )}
    </div>
  )
}

// shared card styles for the desk
const cardS = (c) => ({ background:C.card, border:`1px solid ${C.line}`, borderLeft:`3px solid ${c}`, borderRadius:12, padding:14, marginBottom:10 })
const ttlS  = { fontFamily:C.sans, fontSize:13.5, fontWeight:800, color:C.txt, margin:'0 0 2px' }
const metaS = { fontFamily:C.sans, fontSize:10.5, color:C.mut, margin:'0 0 6px' }
const descS = { fontFamily:C.sans, fontSize:12.5, color:C.txt, lineHeight:1.55, margin:'0 0 8px' }
const linkS = (c) => ({ fontFamily:C.sans, fontSize:11.5, fontWeight:800, color:c, textDecoration:'none' })

// Mazingira-style structured preview: the submission's own facts as chips + a fast
// "open source" link — so an admin can vet a resource / opportunity / event at a
// glance without a slow page screenshot and without leaving the queue.
const factChip = (c) => ({ display:'inline-flex', alignItems:'center', gap:5, fontFamily:C.sans, fontSize:10.5,
  fontWeight:800, color:c, background:`${c}14`, border:`1px solid ${c}40`, borderRadius:999, padding:'3px 9px', maxWidth:'100%' })
function FactCard({ color, chips = [], who, url, urlLabel }) {
  const shown = chips.filter(x => x && x.v)
  if (!shown.length && !who && !url) return null
  return (
    <div style={{ border:`1px solid ${C.line}`, borderRadius:10, background:C.card2, padding:'10px 11px', margin:'6px 0 2px' }}>
      {shown.length > 0 && (
        <div style={{ display:'flex', flexWrap:'wrap', gap:6 }}>
          {shown.map((x, i) => (
            <span key={i} style={factChip(x.c || color)}>
              {x.k ? <b style={{ fontWeight:800, opacity:.65, textTransform:'uppercase', fontSize:9 }}>{x.k}</b> : null}
              <span style={{ overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{x.v}</span>
            </span>
          ))}
        </div>
      )}
      {who && (
        <p style={{ fontFamily:C.sans, fontSize:11, color:C.mut, margin:'8px 0 0', lineHeight:1.5 }}>
          <b style={{ color:C.txt, textTransform:'uppercase', fontSize:9, letterSpacing:'.06em' }}>Who can apply </b>{who}
        </p>
      )}
      {url && <div style={{ marginTop: (shown.length || who) ? 8 : 0 }}><LinkPreview url={url} color={color} label={urlLabel}/></div>}
    </div>
  )
}

// ── 🌿 Quick answers — the instant knowledge base (Nov 2026) ─────────────────
const EMPTY_KNOW = { slug:'', topic:'', question:'', keywordsText:'', answer:'', byline:'Nurse Charity', source:'', source_url:'', language:'en', sort_order:0, sensitive:false, active:false }
const KNOW_LANGS = [['en','English'],['sw','Kiswahili'],['sheng','Sheng']]
function KnowledgeDesk() {
  const [rows, setRows] = useState([])
  const [form, setForm] = usePersisted('know.form', EMPTY_KNOW)
  const [editId, setEditId] = usePersisted('know.editId', null)
  const [lang, setLang] = usePersisted('know.lang', 'en')
  const [filter, setFilter] = usePersisted('know.filter', 'all')
  const [busy, setBusy] = useState(false)
  const [views, setViews] = useState({})
  const load = () => {
    sb.from('ukweli_knowledge').select('*').order('language').order('sort_order').then(({ data }) => setRows(data || []))
    const from = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10)
    const to = new Date().toISOString().slice(0, 10)
    sb.rpc('ukweli_quick_answer_counts', { p_from: from, p_to: to }).then(({ data }) => {
      const m = {}; for (const r of (data || [])) m[r.slug] = r; setViews(m)
    }).catch(() => {})
  }
  useEffect(() => { load() }, [])
  const slugify = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48)
  const save = async () => {
    if (!form.question.trim() || !form.answer.trim()) { toast('Question and answer are required', 'red'); return }
    const slug = (form.slug || '').trim() || slugify(form.question)
    const keywords = (form.keywordsText || '').split(/[,\n]/).map(x => x.trim().toLowerCase()).filter(Boolean)
    const payload = { slug, topic:form.topic.trim() || null, question:form.question.trim(), keywords, answer:form.answer.trim(),
      byline:(form.byline || 'Nurse Charity').trim(), source:form.source.trim() || null, source_url:form.source_url.trim() || null,
      language:form.language, sort_order:Number(form.sort_order) || 0, sensitive:!!form.sensitive, active:!!form.active }
    setBusy(true)
    let error
    if (editId) ({ error } = await sb.from('ukweli_knowledge').update(payload).eq('id', editId))
    else ({ error } = await sb.from('ukweli_knowledge').insert(payload))
    setBusy(false)
    if (error) { toast(/duplicate|unique/.test(error.message) ? 'That slug is taken — change it' : error.message, 'red'); return }
    toast(editId ? '✓ Updated' : '✓ Added', 'green'); setForm(EMPTY_KNOW); setEditId(null); load()
  }
  const editRow = (r) => { setEditId(r.id); setForm({ slug:r.slug || '', topic:r.topic || '', question:r.question || '', keywordsText:(r.keywords || []).join(', '), answer:r.answer || '', byline:r.byline || 'Nurse Charity', source:r.source || '', source_url:r.source_url || '', language:r.language || 'en', sort_order:r.sort_order || 0, sensitive:!!r.sensitive, active:!!r.active }); window.scrollTo({ top:0, behavior:'smooth' }) }
  const reset = () => { setEditId(null); setForm(EMPTY_KNOW) }
  const toggle = async (r) => { const { error } = await sb.from('ukweli_knowledge').update({ active: !r.active }).eq('id', r.id); if (error) toast(error.message, 'red'); else { toast(r.active ? 'Hidden' : '✓ Live', r.active ? 'gold' : 'green'); load() } }
  const del = async (id) => { const { error } = await sb.from('ukweli_knowledge').delete().eq('id', id); if (error) toast(error.message, 'red'); else { toast('Deleted', 'gold'); if (editId === id) reset(); load() } }
  const shown = rows.filter(r => r.language === lang && (filter === 'all' ? true : filter === 'sensitive' ? r.sensitive : filter === 'live' ? r.active : filter === 'pending' ? !r.active : true))
  const pending = rows.filter(r => !r.active).length
  return (
    <div>
      <SectionLabel color={C.gold}>🌿 Quick answers — the instant knowledge base</SectionLabel>
      <p style={{ fontFamily:C.sans, fontSize:12.5, color:C.mut, lineHeight:1.6, margin:'0 0 6px' }}>
        These show instantly under the Ask box when a young person types a matching question, under the
        <strong style={{ color:C.txt }}> {form.byline || 'Nurse Charity'}</strong> byline. Nothing is AI-generated — you write or approve every word.
        {pending > 0 && <strong style={{ color:C.gold }}> · {pending} awaiting review (not yet live)</strong>}
      </p>
      <p style={{ fontFamily:C.sans, fontSize:11.5, color:C.coral, lineHeight:1.55, margin:'0 0 14px' }}>
        ⚠ Entries marked “sensitive” (identity, LGBTQ+, harm-reduction) should get the health <em>and</em> legal lead’s sign-off before you tick “live”.
      </p>
      <div style={{ background:C.card, border:`1px solid ${editId ? C.gold : C.line}`, borderRadius:12, padding:14, marginBottom:18 }}>
        <input value={form.question} onChange={e=>setForm({ ...form, question:e.target.value })} placeholder="The question, in a young person's words *" style={inputStyle}/>
        <textarea value={form.answer} onChange={e=>setForm({ ...form, answer:e.target.value })} placeholder="The answer Nurse Charity gives — warm, accurate, non-judgemental *" style={{ ...inputStyle, minHeight:90, marginTop:8 }}/>
        <input value={form.keywordsText} onChange={e=>setForm({ ...form, keywordsText:e.target.value })} placeholder="Trigger keywords, comma-separated (e.g. prep, protect, hiv)" style={{ ...inputStyle, marginTop:8 }}/>
        <div style={{ display:'flex', gap:8, flexWrap:'wrap', marginTop:8 }}>
          <input value={form.topic} onChange={e=>setForm({ ...form, topic:e.target.value })} placeholder="Topic" style={{ ...inputStyle, width:140 }}/>
          <input value={form.byline} onChange={e=>setForm({ ...form, byline:e.target.value })} placeholder="Byline" style={{ ...inputStyle, width:140 }}/>
          <input value={form.source} onChange={e=>setForm({ ...form, source:e.target.value })} placeholder="Source (WHO…)" style={{ ...inputStyle, width:130 }}/>
        </div>
        <input value={form.source_url} onChange={e=>setForm({ ...form, source_url:e.target.value })} placeholder="Source link (optional)" style={{ ...inputStyle, marginTop:8 }}/>
        <div style={{ display:'flex', gap:12, flexWrap:'wrap', alignItems:'center', margin:'10px 0' }}>
          <select value={form.language} onChange={e=>setForm({ ...form, language:e.target.value })} style={{ ...inputStyle, width:'auto' }}>
            {KNOW_LANGS.map(([k,l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <input type="number" value={form.sort_order} onChange={e=>setForm({ ...form, sort_order:e.target.value })} placeholder="Order" style={{ ...inputStyle, width:84 }}/>
          <label style={{ fontFamily:C.sans, fontSize:12, fontWeight:700, color:C.txt, display:'flex', alignItems:'center', gap:6 }}>
            <input type="checkbox" checked={form.sensitive} onChange={e=>setForm({ ...form, sensitive:e.target.checked })}/> sensitive
          </label>
          <label style={{ fontFamily:C.sans, fontSize:12, fontWeight:700, color:C.txt, display:'flex', alignItems:'center', gap:6 }}>
            <input type="checkbox" checked={form.active} onChange={e=>setForm({ ...form, active:e.target.checked })}/> live
          </label>
        </div>
        <div style={{ display:'flex', gap:8 }}>
          <Btn color={C.gold} onClick={save} disabled={busy || !form.question.trim() || !form.answer.trim()}>{busy ? 'Saving…' : (editId ? 'Save changes' : '＋ Add entry')}</Btn>
          {editId && <Btn ghost color={C.mut} onClick={reset}>Cancel</Btn>}
        </div>
      </div>
      <div style={{ display:'flex', gap:6, marginBottom:10, flexWrap:'wrap' }}>
        {KNOW_LANGS.map(([k,l]) => <Chip key={k} active={lang === k} onClick={()=>setLang(k)} color={C.gold}>{l}</Chip>)}
      </div>
      <div style={{ display:'flex', gap:6, marginBottom:14, flexWrap:'wrap' }}>
        {[['all','All'],['pending','⏳ Pending'],['live','● Live'],['sensitive','⚠ Sensitive']].map(([k,l]) => <Chip key={k} active={filter === k} onClick={()=>setFilter(k)} color={C.sky}>{l}</Chip>)}
      </div>
      {shown.length === 0 && <p style={{ fontFamily:C.sans, fontSize:12.5, color:C.mut, fontStyle:'italic' }}>No entries match this filter.</p>}
      {shown.map(r => (
        <div key={r.id} style={{ background:C.card, border:`1px solid ${r.sensitive ? C.coral : C.line}`, borderLeft:`3px solid ${r.active ? C.mint : C.gold}`, borderRadius:12, padding:14, marginBottom:10, opacity:r.active ? 1 : 0.95 }}>
          <div style={{ display:'flex', gap:8, flexWrap:'wrap', alignItems:'center', marginBottom:7 }}>
            <span style={{ fontFamily:C.sans, fontSize:10, fontWeight:800, letterSpacing:'.04em', textTransform:'uppercase', color:C.on, background:r.active ? C.mint : C.gold, borderRadius:999, padding:'2px 9px' }}>{r.active ? '● Live' : '⏳ Pending'}</span>
            {r.sensitive && <span style={{ fontFamily:C.sans, fontSize:10, fontWeight:800, letterSpacing:'.04em', textTransform:'uppercase', color:'#fff', background:C.coral, borderRadius:999, padding:'2px 9px' }}>⚠ Sensitive — needs legal sign-off</span>}
            {r.topic && <span style={{ fontFamily:C.sans, fontSize:11, color:C.mut }}>{r.topic}</span>}
            {r.source && <span style={{ fontFamily:C.sans, fontSize:11, color:C.teal, fontWeight:700 }}>{r.source}</span>}
          </div>
          <div style={{ fontFamily:C.sans, fontSize:13.5, color:C.txt, fontWeight:800, overflowWrap:'anywhere', marginBottom:5 }}>{r.question}</div>
          <div style={{ fontFamily:C.sans, fontSize:12.5, color:C.txt, opacity:.85, lineHeight:1.6, whiteSpace:'pre-line', marginBottom:5 }}>{r.answer}</div>
          <div style={{ fontFamily:C.sans, fontSize:11, color:C.mut, marginBottom:11 }}>— {r.byline || 'Nurse Charity'}{r.source_url ? ' · ' : ''}{r.source_url && <a href={r.source_url} target="_blank" rel="noopener noreferrer" style={{ color:C.teal, fontWeight:700, textDecoration:'none' }}>source ↗</a>}{views[r.slug] && <span style={{ color:C.teal, fontWeight:700 }}> · 👁 {views[r.slug].views} views · {views[r.slug].people} people (90d)</span>}</div>
          <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
            <Btn small color={r.active ? C.gold : C.mint} ghost={r.active} onClick={()=>toggle(r)}>{r.active ? 'Unpublish' : '✓ Go live'}</Btn>
            <Btn small ghost color={C.gold} onClick={()=>editRow(r)}>Edit</Btn>
            <Btn small ghost color={C.coral} onClick={()=>del(r.id)}>Delete</Btn>
          </div>
        </div>
      ))}
    </div>
  )
}

// ── 📨 Podcast mailbag — episode ideas sourced from the platform ─────────────
const MAILBAG_STATUS = [['idea','💡 Idea'],['shortlisted','⭐ Shortlisted'],['planned','🗓 Planned'],['used','✅ Used'],['archived','🗄 Archived']]
function MailbagDesk() {
  const [rows, setRows] = useState(null)
  const [clips, setClips] = useState({})   // id → signed URL for kept 18+ voice notes
  const [form, setForm] = usePersisted('mailbag.form', { title:'', note:'', theme:'' })
  const [busy, setBusy] = useState(false)
  const [filter, setFilter] = usePersisted('mailbag.filter', 'all')
  const load = () => sb.from('podcast_mailbag').select('*').order('created_at', { ascending:false }).then(({ data }) => {
    const r = data || []; setRows(r)
    r.filter(x => x.voice_path).forEach(x => sb.storage.from('uliza-voice').createSignedUrl(x.voice_path, 3600)
      .then(({ data: u }) => u?.signedUrl && setClips(m => ({ ...m, [x.id]: u.signedUrl }))))
  })
  useEffect(() => { load() }, [])
  // Permanently delete a kept voice note (from storage, the idea and the question).
  const deleteClip = async (r) => {
    if (!r.voice_path || !window.confirm('Delete this voice recording for good? The idea and its text stay.')) return
    const { error } = await sb.storage.from('uliza-voice').remove([r.voice_path])
    if (error) { toast(error.message, 'red'); return }
    await sb.from('podcast_mailbag').update({ voice_path: null }).eq('id', r.id)
    if (r.source_question_id) await sb.from('uliza_questions').update({ voice_path: null }).eq('id', r.source_question_id)
    toast('Recording deleted', 'gold'); load()
  }
  const add = async () => {
    if (!form.title.trim()) { toast('Give the idea a title', 'red'); return }
    setBusy(true)
    const { error } = await sb.from('podcast_mailbag').insert({ title:form.title.trim(), note:form.note.trim() || null, theme:form.theme.trim() || null, status:'idea' })
    setBusy(false)
    if (error) toast(error.message, 'red'); else { toast('📨 Added', 'green'); setForm({ title:'', note:'', theme:'' }); load() }
  }
  const setStatus = async (r, status) => { const { error } = await sb.from('podcast_mailbag').update({ status }).eq('id', r.id); if (error) toast(error.message, 'red'); else load() }
  const del = async (id) => {
    const r = (rows || []).find(x => x.id === id)
    if (r?.voice_path) {   // never leave an orphaned recording behind
      await sb.storage.from('uliza-voice').remove([r.voice_path])
      if (r.source_question_id) await sb.from('uliza_questions').update({ voice_path: null }).eq('id', r.source_question_id)
    }
    const { error } = await sb.from('podcast_mailbag').delete().eq('id', id); if (error) toast(error.message, 'red'); else { toast('Deleted', 'gold'); load() }
  }
  const shown = (rows || []).filter(r => filter === 'all' ? true : r.status === filter)
  return (
    <div>
      <SectionLabel color={C.sky}>📨 Podcast mailbag — episode ideas from the platform</SectionLabel>
      <p style={{ fontFamily:C.sans, fontSize:12.5, color:C.mut, lineHeight:1.6, margin:'0 0 14px' }}>
        A bucket of real questions and ideas worth turning into podcast episodes. Add one here, or tap “📨 Mailbag” on any
        question in the Uliza desk to drop it in. Voice-note questions whose askers agreed to podcast use arrive here
        automatically when you answer them. Move ideas through to “Used” as episodes ship.
        <br/><strong style={{ color:C.txt }}>Before broadcast:</strong> only play clips marked “voice OK (18+)”, and alter the voice
        (pitch <em>and</em> formant/timbre, not pitch alone — a simple pitch shift can be reversed), or have a host re-voice it.
        Delete the recording once the episode is done.
      </p>
      <div style={{ background:C.card, border:`1px solid ${C.line}`, borderRadius:12, padding:14, marginBottom:18 }}>
        <input value={form.title} onChange={e=>setForm({ ...form, title:e.target.value })} placeholder="Idea / question title *" style={inputStyle}/>
        <textarea value={form.note} onChange={e=>setForm({ ...form, note:e.target.value })} placeholder="The angle — why it's interesting, who it speaks to…" style={{ ...inputStyle, minHeight:60, marginTop:8 }}/>
        <input value={form.theme} onChange={e=>setForm({ ...form, theme:e.target.value })} placeholder="Theme (optional)" style={{ ...inputStyle, marginTop:8 }}/>
        <div style={{ marginTop:12 }}><Btn color={C.sky} onClick={add} disabled={busy || !form.title.trim()}>{busy ? 'Adding…' : '＋ Add idea'}</Btn></div>
      </div>
      <div style={{ display:'flex', gap:6, marginBottom:12, flexWrap:'wrap' }}>
        <Chip active={filter === 'all'} onClick={()=>setFilter('all')} color={C.sky}>All</Chip>
        {MAILBAG_STATUS.map(([k,l]) => <Chip key={k} active={filter === k} onClick={()=>setFilter(k)} color={C.sky}>{l}</Chip>)}
      </div>
      {rows === null && <p style={{ fontFamily:C.sans, fontSize:12, color:C.mut, fontStyle:'italic' }}>Loading…</p>}
      {rows !== null && shown.length === 0 && <p style={{ fontFamily:C.sans, fontSize:12.5, color:C.mut, fontStyle:'italic' }}>Nothing here yet.</p>}
      {shown.map(r => (
        <div key={r.id} style={{ background:C.card, border:`1px solid ${C.line}`, borderLeft:`3px solid ${C.sky}`, borderRadius:12, padding:14, marginBottom:9 }}>
          <div style={{ display:'flex', justifyContent:'space-between', gap:10, flexWrap:'wrap' }}>
            <p style={{ fontFamily:C.sans, fontSize:13.5, fontWeight:800, color:C.txt, margin:0, overflowWrap:'anywhere', flex:1, minWidth:0 }}>{r.title}</p>
            <span style={{ fontFamily:C.sans, fontSize:10.5, color:C.mut }}>{timeAgo(r.created_at)}</span>
          </div>
          {r.voice_consent && (
            <p style={{ fontFamily:C.sans, fontSize:11, fontWeight:800, margin:'6px 0 0', color: isPodcastConsent(r.voice_consent) ? C.sky : C.coral }}>
              {VOICE_CONSENT[r.voice_consent]?.[0]}{r.voice_consent === 'answer_only' ? ' — use the theme only, don’t quote or play it' : ''}
            </p>
          )}
          {r.voice_path && (
            <div style={{ marginTop:6 }}>
              {clips[r.id] ? <audio controls preload="none" src={clips[r.id]} style={{ width:'100%', height:36 }}/>
                : <p style={{ fontFamily:C.sans, fontSize:11, color:C.mut, margin:0 }}>Loading recording…</p>}
              <Btn small ghost color={C.coral} onClick={()=>deleteClip(r)}>🗑 Delete recording</Btn>
            </div>
          )}
          {r.note && <p style={{ fontFamily:C.sans, fontSize:12, color:C.mut, margin:'6px 0 0', lineHeight:1.5, whiteSpace:'pre-line' }}>{r.note}</p>}
          <div style={{ display:'flex', gap:8, alignItems:'center', flexWrap:'wrap', marginTop:10 }}>
            <select value={r.status} onChange={e=>setStatus(r, e.target.value)} style={{ ...inputStyle, width:'auto', padding:'6px 10px' }}>
              {MAILBAG_STATUS.map(([k,l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            {r.theme && <span style={{ fontFamily:C.sans, fontSize:11, color:C.teal, fontWeight:700 }}>#{r.theme}</span>}
            <span style={{ flex:1 }}/>
            <Btn small ghost color={C.coral} onClick={()=>del(r.id)}>Delete</Btn>
          </div>
        </div>
      ))}
    </div>
  )
}

// ── ✍️ My Sheng — community suggestions for better Sheng wording (Nov 2026) ──
const SHENG_STATUS = [['new','🆕 New'],['applied','✅ Applied'],['declined','🚫 Declined']]
function MyShengDesk() {
  const [rows, setRows] = useState(null)
  const [filter, setFilter] = usePersisted('mysheng.filter', 'new')
  const load = () => sb.from('ukweli_sheng_suggestions').select('*').order('created_at', { ascending:false }).limit(500).then(({ data }) => setRows(data || []))
  useEffect(() => { load() }, [])
  const setStatus = async (r, status) => { const { error } = await sb.from('ukweli_sheng_suggestions').update({ status }).eq('id', r.id); if (error) toast(error.message, 'red'); else load() }
  const del = async (id) => { const { error } = await sb.from('ukweli_sheng_suggestions').delete().eq('id', id); if (error) toast(error.message, 'red'); else { toast('Deleted', 'gold'); load() } }
  const copy = async (t) => { try { await navigator.clipboard.writeText(t || ''); toast('Copied', 'green') } catch { /* ignore */ } }
  const shown = (rows || []).filter(r => filter === 'all' ? true : r.status === filter)
  const newCount = (rows || []).filter(r => r.status === 'new').length
  return (
    <div>
      <SectionLabel color={C.teal}>✍️ My Sheng — suggestions from young users</SectionLabel>
      <p style={{ fontFamily:C.sans, fontSize:12.5, color:C.mut, lineHeight:1.6, margin:'0 0 14px' }}>
        When the Sheng doesn’t land, young people suggest a better phrasing right in the app. Review each one, copy the wording
        you like into the relevant Quick answer (or Myth/Learn card), then mark it Applied.{newCount > 0 ? ` · ${newCount} new` : ''}
      </p>
      <div style={{ display:'flex', gap:6, marginBottom:14, flexWrap:'wrap' }}>
        <Chip active={filter === 'all'} onClick={()=>setFilter('all')} color={C.teal}>All</Chip>
        {SHENG_STATUS.map(([k,l]) => <Chip key={k} active={filter === k} onClick={()=>setFilter(k)} color={C.teal}>{l}</Chip>)}
      </div>
      {rows === null && <p style={{ fontFamily:C.sans, fontSize:12, color:C.mut, fontStyle:'italic' }}>Loading…</p>}
      {rows !== null && shown.length === 0 && <p style={{ fontFamily:C.sans, fontSize:12.5, color:C.mut, fontStyle:'italic' }}>Nothing here yet.</p>}
      {shown.map(r => (
        <div key={r.id} style={{ background:C.card, border:`1px solid ${C.line}`, borderLeft:`3px solid ${r.status === 'applied' ? C.mint : r.status === 'declined' ? C.coral : C.teal}`, borderRadius:12, padding:14, marginBottom:10 }}>
          <div style={{ display:'flex', justifyContent:'space-between', gap:10, flexWrap:'wrap', marginBottom:6 }}>
            <span style={{ fontFamily:C.sans, fontSize:10.5, color:C.mut }}>{r.entry_slug ? r.entry_slug + ' · ' : ''}{r.lang} · {timeAgo(r.created_at)}</span>
            <span style={{ fontFamily:C.sans, fontSize:10.5, fontWeight:800, color: r.status === 'applied' ? C.mint : r.status === 'declined' ? C.coral : C.teal }}>{(SHENG_STATUS.find(s => s[0] === r.status) || [,r.status])[1]}</span>
          </div>
          {r.original_text && <p style={{ fontFamily:C.sans, fontSize:12.5, color:C.mut, margin:'0 0 6px', lineHeight:1.5 }}><span style={{ fontWeight:700 }}>Was:</span> “{r.original_text}”</p>}
          <p style={{ fontFamily:C.sans, fontSize:14, color:C.txt, fontWeight:700, margin:'0 0 6px', lineHeight:1.5, overflowWrap:'anywhere' }}>“{r.suggestion}”</p>
          {r.note && <p style={{ fontFamily:C.sans, fontSize:12, color:C.mut, margin:'0 0 8px', lineHeight:1.5 }}>{r.note}</p>}
          <div style={{ display:'flex', gap:8, flexWrap:'wrap', marginTop:8 }}>
            <Btn small ghost color={C.sky} onClick={()=>copy(r.suggestion)}>Copy wording</Btn>
            <Btn small color={C.mint} onClick={()=>setStatus(r, 'applied')} disabled={r.status === 'applied'}>✅ Applied</Btn>
            <Btn small ghost onClick={()=>setStatus(r, 'declined')} disabled={r.status === 'declined'}>Decline</Btn>
            <Btn small ghost color={C.coral} onClick={()=>del(r.id)}>Delete</Btn>
          </div>
        </div>
      ))}
    </div>
  )
}
