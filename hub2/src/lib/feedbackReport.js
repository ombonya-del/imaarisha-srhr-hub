// ── UkweliSRHR feedback report (PDF, for the dev team) ───────────────────────
// Built in the browser from the rows the Feedback desk already loaded.
// Themes come from the uliza-draft function (mode "feedback_themes"), which
// groups comments by id — every quote printed is the young person's own words.
// jsPDF is loaded only when a report is made, so the admin app stays light.

const SECTION_NAMES = { ask:'Uliza', myths:'Myth-busters', disinfo:'Trending', learn:'Learn', fika:'Hebu Fika' }
const LANG_NAMES = { en:'English', sw:'Kiswahili', sheng:'Sheng' }
const FIELD = { confusing:'Confusing / didn’t work', missing:'Missing / wanted', liked:'Liked' }

const INK = [46, 51, 56], MUTED = [110, 118, 130], LINE = [222, 220, 232]
const GOLD = [217, 154, 38], LILAC = [139, 92, 246], CORAL = [226, 85, 47], MINT = [62, 155, 79], SKY = [45, 127, 214]

// Standard PDF fonts only cover Western characters: drop emoji etc.
const clean = (s) => String(s ?? '')
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...')
  .replace(/[^\x09\x0A\x0D\x20-\x7E -ÿ]/g, '').replace(/[ \t]+/g, ' ').trim()
const avgOf = (rs) => { const r = rs.filter(x => x.rating); return r.length ? r.reduce((s, x) => s + x.rating, 0) / r.length : null }
const fmtAvg = (a) => a == null ? '-' : a.toFixed(1)
const day = (d) => new Date(d).toLocaleDateString('en-GB', { day:'numeric', month:'short', year:'numeric' })
const weekStart = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x }

function breakdown(rows, keyFn) {
  const g = {}
  rows.forEach(r => { const k = keyFn(r); (g[k] = g[k] || []).push(r) })
  return Object.entries(g).sort((a, b) => b[1].length - a[1].length).map(([k, rs]) => [
    k, rs.length, fmtAvg(avgOf(rs)), rs.filter(r => r.rating && r.rating <= 2).length,
    rs.filter(r => r.confusing).length, rs.filter(r => r.missing).length,
  ])
}

export async function buildFeedbackReport({ rows, periodLabel, partnerLabel, partnerName, themes, themeError }) {
  const [{ jsPDF }, at] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const autoTable = [at.default, at.autoTable, at.default?.default, at.default?.autoTable].find(f => typeof f === 'function')
  const doc = new jsPDF({ unit:'mm', format:'a4' })
  const W = 210, M = 16, CW = W - 2 * M
  let y = M

  const ensure = (h) => { if (y + h > 297 - 18) { doc.addPage(); y = M } }
  const h1 = (t) => { ensure(16); y += 4; doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(...INK); doc.text(clean(t), M, y); y += 2.5
    doc.setDrawColor(...GOLD); doc.setLineWidth(0.6); doc.line(M, y, M + 24, y); y += 6 }
  const h2 = (t, col = INK) => { ensure(10); doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.setTextColor(...col); doc.text(clean(t), M, y); y += 5 }
  const para = (t, { size = 9.5, col = INK, style = 'normal', indent = 0, gap = 2 } = {}) => {
    doc.setFont('helvetica', style); doc.setFontSize(size); doc.setTextColor(...col)
    const lines = doc.splitTextToSize(clean(t), CW - indent)
    lines.forEach(l => { ensure(size * 0.45); doc.text(l, M + indent, y); y += size * 0.43 })
    y += gap
  }
  const table = (head, body, opts = {}) => {
    autoTable(doc, {
      startY: y, head: [head.map(clean)], body: body.map(r => r.map(v => clean(v))), margin: { left: M, right: M },
      styles: { font:'helvetica', fontSize: 8.5, cellPadding: 1.8, textColor: INK, lineColor: LINE, lineWidth: 0.1, overflow:'linebreak' },
      headStyles: { fillColor: [239, 237, 246], textColor: INK, fontStyle:'bold' },
      alternateRowStyles: { fillColor: [250, 249, 253] }, ...opts,
    })
    y = doc.lastAutoTable.finalY + 6
  }
  const bars = (items, color, max) => {   // [[label, value, sublabel]]
    const top = max || Math.max(1, ...items.map(i => i[1]))
    items.forEach(([label, v, sub]) => {
      ensure(6)
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...MUTED); doc.text(clean(label), M, y)
      doc.setFillColor(239, 237, 246); doc.rect(M + 32, y - 3, CW - 52, 3.6, 'F')
      if (v) { doc.setFillColor(...color); doc.rect(M + 32, y - 3, Math.max(0.8, (CW - 52) * v / top), 3.6, 'F') }
      doc.setTextColor(...INK); doc.setFont('helvetica', 'bold'); doc.text(String(sub ?? v), M + CW - 16, y)
      y += 5.4
    })
    y += 2
  }

  const byId = Object.fromEntries(rows.map(r => [r.id, r]))
  const rated = rows.filter(r => r.rating)
  const avg = avgOf(rows)
  const nConf = rows.filter(r => r.confusing).length, nMiss = rows.filter(r => r.missing).length, nLike = rows.filter(r => r.liked).length
  const nNew = rows.filter(r => r.status === 'new').length, nAct = rows.filter(r => r.status === 'actioned').length
  const pct = (n) => rows.length ? `${Math.round(100 * n / rows.length)}%` : '-'

  // ── Cover band ──
  doc.setFillColor(...GOLD); doc.rect(0, 0, W / 3, 2.2, 'F'); doc.setFillColor(...MINT); doc.rect(W / 3, 0, W / 3, 2.2, 'F'); doc.setFillColor(...CORAL); doc.rect(2 * W / 3, 0, W / 3, 2.2, 'F')
  y = 18
  doc.setFont('helvetica', 'bold'); doc.setFontSize(20); doc.setTextColor(...INK); doc.text('UkweliSRHR feedback report', M, y); y += 7
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(...MUTED)
  doc.text(clean(`For the development team  |  ${periodLabel}  |  ${partnerLabel}`), M, y); y += 5
  doc.text(clean(`Generated ${day(new Date())} from ${rows.length} anonymous responses. Internal - not for partners.`), M, y); y += 8

  // ── 1. Summary ──
  h1('1. At a glance')
  table(['Responses', 'Average rating', 'Rated 1-2 (unhappy)', 'Reported something confusing', 'Asked for something missing', 'Still unread', 'Actioned'],
    [[rows.length, avg == null ? '-' : `${fmtAvg(avg)} / 5 (${rated.length} rated)`, rated.filter(r => r.rating <= 2).length,
      `${nConf} (${pct(nConf)})`, `${nMiss} (${pct(nMiss)})`, nNew, nAct]],
    { styles: { fontSize: 8.5, halign:'center', cellPadding: 2 } })
  if (themes?.summary) { h2('What to fix or build next (AI summary - check against the quotes below)', LILAC); para(themes.summary) }
  h2('Rating distribution')
  bars([5, 4, 3, 2, 1].map(n => [`${n} / 5`, rated.filter(r => r.rating === n).length]), SKY)

  // ── 2. Trend ──
  h1('2. Trend by week')
  const weeks = {}
  rows.forEach(r => { const k = weekStart(r.created_at).toISOString().slice(0, 10); (weeks[k] = weeks[k] || []).push(r) })
  const wk = Object.entries(weeks).sort((a, b) => a[0].localeCompare(b[0]))
  if (wk.length) {
    bars(wk.map(([k, rs]) => [`w/c ${day(k).replace(/ \d{4}$/, '')}`, rs.length, `${rs.length}  (avg ${fmtAvg(avgOf(rs))})`]), GOLD)
    table(['Week starting', 'Responses', 'Avg rating', 'Confusing', 'Missing'],
      wk.map(([k, rs]) => [day(k), rs.length, fmtAvg(avgOf(rs)), rs.filter(r => r.confusing).length, rs.filter(r => r.missing).length]))
  } else para('No responses in this period.', { col: MUTED })

  // ── 3. Breakdowns ──
  h1('3. Where it comes from')
  const bh = ['', 'Responses', 'Avg rating', 'Rated 1-2', 'Confusing', 'Missing']
  h2('By app section (where they were when they gave feedback)')
  table(['Section', ...bh.slice(1)], breakdown(rows, r => SECTION_NAMES[r.tab] || r.tab || 'Unknown'))
  h2('By language')
  table(['Language', ...bh.slice(1)], breakdown(rows, r => LANG_NAMES[r.lang] || r.lang || 'Unknown'))
  h2('By device')
  table(['Device', ...bh.slice(1)], breakdown(rows, r => r.device || 'Unknown'))
  h2('By partner link')
  table(['Partner', ...bh.slice(1)], breakdown(rows, r => partnerName(r.ref)))
  h2('By county (only where shared)')
  table(['County', ...bh.slice(1)], breakdown(rows, r => r.county || 'Not shared'))

  // ── 4. Themes ──
  h1('4. What they are telling us')
  if (themeError) para(`Themes could not be generated (${themeError}). Every comment is listed in the appendix.`, { col: CORAL })
  else para('Comments grouped into themes by AI. Counts and quotes are from the real comments; the suggested fixes are a starting point, not a diagnosis.', { col: MUTED, size: 8.5 })
  ;['confusing', 'missing', 'liked'].forEach(field => {
    const list = (themes?.[field] || []).filter(t => (t.ids || []).some(id => byId[id]?.[field]))
    if (!list.length) return
    h2(FIELD[field], field === 'confusing' ? CORAL : field === 'missing' ? LILAC : MINT)
    table(field === 'liked' ? ['Theme', 'Mentions', 'Sections'] : ['Theme', 'Type', 'Mentions', 'Sections', 'Suggested next step'],
      list.map(t => {
        const ids = (t.ids || []).filter(id => byId[id]?.[field])
        const secs = [...new Set(ids.map(id => SECTION_NAMES[byId[id].tab] || byId[id].tab).filter(Boolean))].join(', ')
        return field === 'liked' ? [t.theme, ids.length, secs] : [t.theme, t.type || '', ids.length, secs, t.fix || '']
      }),
      field === 'liked' ? {} : { columnStyles: { 0: { cellWidth: 42, fontStyle:'bold' }, 1: { cellWidth: 20 }, 2: { cellWidth: 19, halign:'center' }, 3: { cellWidth: 26 } } })
    if (field !== 'liked') {
      list.forEach(t => {
        const ids = (t.ids || []).filter(id => byId[id]?.[field]).slice(0, 3)
        if (!ids.length) return
        para(t.theme, { style:'bold', size: 8.8, gap: 0.5 })
        ids.forEach(id => { const r = byId[id]
          para(`"${r[field]}"  - ${SECTION_NAMES[r.tab] || r.tab || '?'}, ${LANG_NAMES[r.lang] || r.lang || '?'}${r.rating ? `, rated ${r.rating}/5` : ''}`, { size: 8.5, col: MUTED, indent: 4, gap: 0.6 })
        })
        y += 1.5
      })
    }
  })

  // ── 5. Actioned ──
  h1('5. What we changed')
  const acted = rows.filter(r => r.status === 'actioned').sort((a, b) => String(b.actioned_at || '').localeCompare(String(a.actioned_at || '')))
  if (acted.length) table(['Actioned', 'Section', 'Feedback', 'What we changed'],
    acted.map(r => [r.actioned_at ? day(r.actioned_at) : '-', SECTION_NAMES[r.tab] || r.tab || '', [r.confusing, r.missing, r.liked].filter(Boolean).join(' / '), r.action_note || '']),
    { columnStyles: { 0: { cellWidth: 22 }, 1: { cellWidth: 22 } } })
  else para('Nothing marked as actioned in this period yet. Use "Actioned" on a feedback item in the admin to record what changed.', { col: MUTED })

  // ── Appendix ──
  h1('Appendix: every comment')
  table(['Date', 'Rating', 'Section', 'Lang', 'Liked', 'Confusing', 'Missing', 'Status'],
    [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at)).filter(r => r.liked || r.confusing || r.missing).map(r => [
      day(r.created_at), r.rating || '', SECTION_NAMES[r.tab] || r.tab || '', r.lang || '', r.liked || '', r.confusing || '', r.missing || '', r.status]),
    { styles: { fontSize: 7.5, cellPadding: 1.4, textColor: INK, lineColor: LINE, lineWidth: 0.1, overflow:'linebreak' },
      columnStyles: { 0: { cellWidth: 19 }, 1: { cellWidth: 11, halign:'center' }, 2: { cellWidth: 17 }, 3: { cellWidth: 9 }, 7: { cellWidth: 15 } } })

  // Footer on every page
  const pages = doc.getNumberOfPages()
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...MUTED)
    doc.text('UkweliSRHR feedback report - internal, for the dev team. Anonymous: no names or contacts are collected.', M, 290)
    doc.text(`${i} / ${pages}`, W - M, 290, { align:'right' })
  }
  doc.save(`ukweli-feedback-report_${new Date().toISOString().slice(0, 10)}.pdf`)
}
