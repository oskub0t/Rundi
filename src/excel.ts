/**
 * Excel in and out, entirely in the browser.
 * The full export has readable sheets plus a hidden "rundi" sheet holding the plan as JSON.
 * On import the JSON is the base, and any cell changed by hand on the roster sheet is laid on top.
 */
import type { Workbook, Worksheet } from 'exceljs'
import type { Lang, Project } from './engine/types'
import { analyse } from './engine/analytics'
import { daysOf, normalize } from './engine/model'
import { holidayOn, isISO, isoWeek, toDay, weekday } from './engine/dates'
import { ownShift, timesOf, eachHit, HISTORY } from './engine/rules'
import { clock, hours, words, fmtRange } from './i18n'

const DATA = 'rundi', CHUNK = 30000, HEAD = 5, FIRST = 4 // roster: row 5 is the date row, column D the first day
const FILL = ['FFFBE3A6', 'FFF6C3D3', 'FFC5C8F4', 'FFB3E4DA', 'FFF9CDB4', 'FFDAD2EC']
const INK = 'FF10201B', RULE = 'FFD5DED9', WEEKEND = 'FFEFF4F1', ABSENT = 'FFE2E6E4'

const lib = async () => (await import('exceljs')).default

const solid = (argb: string) => ({ type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb } })
const edge = { style: 'thin' as const, color: { argb: RULE } }
const box = { top: edge, left: edge, bottom: edge, right: edge }
const sheetName = (s: string) => s.replace(/[*?:\\/[\]]/g, ' ').slice(0, 31)
const col = (n: number): string => (n > 26 ? col(Math.floor((n - 1) / 26)) : '') + String.fromCharCode(65 + ((n - 1) % 26))

function rosterSheet(wb: Workbook, p: Project, lang: Lang, full: boolean) {
  const t = words(lang, p.open), days = daysOf(p), a = analyse(p)
  const ws = wb.addWorksheet(sheetName(t.nav.roster), {
    views: [{ state: 'frozen', xSplit: 3, ySplit: HEAD }],
    pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: `3:${HEAD}` },
  })
  ws.getColumn(1).hidden = true
  ws.getColumn(2).width = 24
  ws.getColumn(3).width = 9
  days.forEach((_, i) => (ws.getColumn(FIRST + i).width = 4.4))
  ws.getCell('B1').value = p.name
  ws.getCell('B1').font = { bold: true, size: 16, color: { argb: INK } }
  ws.getCell('B2').value = fmtRange(lang, days[0], days[days.length - 1])
  ws.getCell(HEAD, 2).value = t.person
  ws.getCell(HEAD, 3).value = t.h
  days.forEach((iso, i) => {
    const c = FIRST + i, wd = weekday(toDay(iso)), hol = holidayOn(toDay(iso))
    if (wd === 0) { ws.mergeCells(3, c, 3, c + 6); ws.getCell(3, c).value = `${t.week} ${isoWeek(iso)}` }
    ws.getCell(4, c).value = t.weekdays[wd]
    const d = ws.getCell(HEAD, c)
    d.value = new Date(`${iso}T00:00:00Z`)
    d.numFmt = 'd.m.'
    if (hol) d.note = hol[lang]
    for (const r of [4, HEAD]) { ws.getCell(r, c).alignment = { horizontal: 'center' }; if (wd >= 5 || hol) ws.getCell(r, c).fill = solid(WEEKEND) }
  })
  for (const r of [3, 4, HEAD]) ws.getRow(r).font = { bold: true, size: 9, color: { argb: INK } }

  const last = HEAD + p.employees.length, lastCol = col(FIRST + days.length - 1)
  p.employees.forEach((e, i) => {
    const r = HEAD + 1 + i
    ws.getCell(r, 1).value = e.id
    ws.getCell(r, 2).value = e.name
    const parts = p.shifts.map(s => `COUNTIF(${col(FIRST)}${r}:${lastCol}${r},"${s.letter[lang].replace(/"/g, '""')}")*${Math.max(0, s.duration - s.unpaidBreak) / 60}`)
    // days with hours of their own show the hours instead of the shift's letter
    const mine = new Map((a.ctx.own[i] ?? []).flatMap(x => (x && x.s >= 0 ? [[hours(x), x.paid]] : [])))
    mine.forEach((paid, label) => parts.push(`COUNTIF(${col(FIRST)}${r}:${lastCol}${r},"${label}")*${paid}`))
    ws.getCell(r, 3).value = { formula: parts.join('+') || '0', result: a.people[i].hours }
    ws.getCell(r, 3).numFmt = '0.0'
    days.forEach((iso, k) => {
      const c = ws.getCell(r, FIRST + k), s = p.shifts.find(x => x.id === p.assignments[e.id]?.[iso])
      c.border = box
      c.alignment = { horizontal: 'center' }
      const own = s ? a.ctx.own[i]?.[weekday(toDay(iso))] : null
      if (s) { c.value = own && p.shifts[own.s] === s ? hours(own) : s.letter[lang]; c.fill = solid(FILL[s.color]); c.font = { bold: true, color: { argb: INK } }; if (c.value !== s.letter[lang]) c.alignment = { horizontal: 'center', shrinkToFit: true } }
      else if (full && a.ctx.absent[i][k] === 1) c.fill = solid(ABSENT)
      else if (weekday(toDay(iso)) >= 5) c.fill = solid(WEEKEND)
    })
  })
  p.shifts.forEach((s, i) => {
    const r = last + 2 + i
    ws.getCell(r, 2).value = `${s.letter[lang]}  ${s.name[lang]} ${clock(s.start)}–${clock(s.start + s.duration)}`
    ws.getCell(r, 2).fill = solid(FILL[s.color])
    days.forEach((_, k) => {
      const c = col(FIRST + k), cell = ws.getCell(r, FIRST + k)
      const range = `${c}${HEAD + 1}:${c}${Math.max(last, HEAD + 1)}`, labels = new Set<string>([s.letter[lang].replace(/"/g, '""')])
      // everyone in on this shift, and those whose own hours reach into it
      let there = 0
      p.employees.forEach((_, e) => {
        const now = a.rows[e][k + HISTORY]
        if (now < 0) return
        const x = timesOf(a.ctx, e, k, now)
        if (x === a.ctx.std[now]) { if (now === i) there++; return }
        eachHit(a.ctx, e, k, now, at => { if (at === k * a.ctx.S + i) { labels.add(hours(x)); there++ } })
      })
      cell.value = { formula: [...labels].map(l => `COUNTIF(${range},"${l}")`).join('+'), result: there }
      cell.alignment = { horizontal: 'center' }
      cell.font = a.daily[k].have[i] < a.daily[k].need[i] ? { bold: true, color: { argb: 'FFB3261E' } } : { color: { argb: INK } }
    })
  })
  return ws
}

const table = (ws: Worksheet, head: string[], rows: (string | number | Date | null)[][]) => {
  ws.addRow(head).font = { bold: true }
  rows.forEach(r => ws.addRow(r))
  ws.views = [{ state: 'frozen', ySplit: 1 }]
  head.forEach((h, i) => {
    const widest = Math.max(h.length, ...rows.map(r => (r[i] instanceof Date ? 10 : String(r[i] ?? '').length)))
    ws.getColumn(i + 1).width = Math.min(46, widest + 3)
  })
}

export async function buildWorkbook(p: Project, lang: Lang, full: boolean): Promise<ArrayBuffer> {
  const Excel = await lib(), wb = new Excel.Workbook(), t = words(lang, p.open)
  wb.creator = 'Rundi'
  rosterSheet(wb, p, lang, full)
  if (full) {
    const add = (n: string) => wb.addWorksheet(sheetName(n))
    table(add(t.nav.team), [t.name, t.perWeek, t.crewIs, t.skills, t.rotationTitle, t.pattern],
      p.employees.map(e => [e.name, e.hours === null ? t.shared : e.hoursMax ? `${e.hours}–${e.hoursMax}` : e.hours, e.self ? t.selfOne : t.staffOne, e.skills.join(', '), t.rot[e.rotation.mode],
        e.rotation.mode === 'pattern' ? e.rotation.pattern.map(x => p.shifts.find(s => s.id === x)?.letter[lang] ?? '-').join('') : null]))
    table(add(t.prefsTitle), [t.name, t.shiftTypes, ...t.weekdays],
      p.employees.flatMap(e => p.shifts.map(s => [e.name, s.name[lang], ...e.prefs.map((d, wd) => { const h = e.own[wd]; return h ? (p.shifts[ownShift(p, wd, h)] === s ? hours(h) : null) : t.pref[String(d[s.id] ?? 0)] })])))
    table(add(t.absTitle), [t.name, t.type, t.from, t.to],
      p.employees.flatMap(e => e.absences.map(x => [e.name, t.abs[x.type], new Date(`${x.from}T00:00:00Z`), new Date(`${x.to}T00:00:00Z`)])))
    table(add(t.nav.shifts), [t.name, t.letter, t.startTime, `${t.duration} (${t.h})`, `${t.brk} (${t.min})`, t.most, ...t.weekdays, ...p.skills],
      p.shifts.map(s => [s.name[lang], s.letter[lang], clock(s.start), s.duration / 60, s.unpaidBreak, s.max, ...s.need, ...p.skills.map(k => s.skills[k] ?? 0)]))
    table(add(t.nav.rules), [t.nav.rules, ''], [
      ...Object.entries(t.rule).map(([k, v]) => [v[0], p.rules[k as 'minRest']]),
      [t.holTitle, t.hol[p.rules.holidays]],
      ...Object.entries(t.weight).map(([k, v]) => [v[0], t.levels[p.weights[k as 'hours']]]),
    ])
    const ws = wb.addWorksheet(DATA, { state: 'veryHidden' })
    const json = JSON.stringify({ lang, project: p })
    for (let i = 0; i < json.length; i += CHUNK) ws.addRow([json.slice(i, i + CHUNK)])
  }
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer
}

export interface Imported { project: Project; edits: number; unknown: string[] }
export class ImportError extends Error { constructor(public reason: 'bad' | 'unreadable') { super(reason) } }

const text = (v: unknown): string => {
  if (v === null || v === undefined) return ''
  if (typeof v === 'object') {
    const o = v as { richText?: { text: string }[]; result?: unknown; text?: unknown }
    if (o.richText) return o.richText.map(r => r.text).join('')
    return text(o.result ?? o.text ?? '')
  }
  return String(v)
}

export async function readWorkbook(buf: ArrayBuffer): Promise<Imported> {
  const Excel = await lib(), wb = new Excel.Workbook()
  try { await wb.xlsx.load(buf) } catch { throw new ImportError('unreadable') }
  const data = wb.getWorksheet(DATA)
  if (!data) throw new ImportError('bad')
  let json = ''
  data.eachRow(r => { json += text(r.getCell(1).value) })
  let raw: { lang?: unknown; project?: unknown }
  try { raw = JSON.parse(json) } catch { throw new ImportError('bad') }
  const project = normalize(raw?.project)
  if (!project) throw new ImportError('bad')

  // lay hand edits from the visible roster on top
  const lang: Lang = raw.lang === 'en' ? 'en' : 'fi'
  const ws = wb.worksheets[0], unknown = new Set<string>()
  let edits = 0
  if (ws && ws.name !== DATA) {
    const inPeriod = new Set(daysOf(project))
    const dates: [number, string][] = []
    ws.getRow(HEAD).eachCell((c, n) => {
      if (n < FIRST || !(c.value instanceof Date)) return
      const iso = c.value.toISOString().slice(0, 10)
      if (isISO(iso) && inPeriod.has(iso)) dates.push([n, iso])
    })
    const people = new Map(project.employees.map(e => [e.id, e]))
    const locks = new Set(project.locks)
    ws.eachRow((row, r) => {
      const id = text(row.getCell(1).value)
      if (r <= HEAD || !people.has(id)) return
      const mine = (project.assignments[id] ??= {})
      for (const [n, iso] of dates) {
        const v = text(row.getCell(n).value).trim().toUpperCase()
        const wd = weekday(toDay(iso)), own = people.get(id)!.own[wd]
        const s = own && v === hours(own) ? project.shifts[ownShift(project, wd, own)] : project.shifts.find(x => x.letter[lang].toUpperCase() === v)
        if (v && !s) { unknown.add(v.slice(0, 12)); continue }
        if ((mine[iso] ?? '') === (s?.id ?? '')) continue
        if (s) mine[iso] = s.id; else delete mine[iso]
        locks.add(`${id}|${iso}`)
        edits++
      }
    })
    project.locks = [...locks]
  }
  return { project, edits, unknown: [...unknown].slice(0, 8) }
}

export async function download(p: Project, lang: Lang, full: boolean) {
  const buf = await buildWorkbook(p, lang, full)
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `${p.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'Rundi'} ${p.start}${full ? '' : lang === 'fi' ? ' henkilöstölle' : ' for team'}.xlsx`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
