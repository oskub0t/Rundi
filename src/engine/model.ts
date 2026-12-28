import type { Absence, AbsenceType, Assignments, Balance, Employee, Pref, Project, Rotation, RotationMode, Rules, Shift, WeightKey, Weights } from './types'
import { addDays, fromDay, isISO, mondayOf, toDay, todayISO } from './dates'
import { compile, HISTORY, paidHours, placeHours, timesOf, toRow } from './rules'

export const uid = () => Math.random().toString(36).slice(2, 10)

export const defaultRules: Rules = {
  minRest: 11, maxConsecDays: 5, maxConsecNights: 5, nightRecovery: 32, weeklyRest: 35, maxWeekHours: 48,
  extraHours: 4, maxWeekendsInRow: 3, holidays: 'sunday',
}
export const defaultWeights: Weights = { hours: 2, fairness: 2, prefs: 2, rotation: 2, rhythm: 2 }

export const defaultShifts = (): Shift[] => [
  { id: 'am', name: { fi: 'Aamu', en: 'Morning' }, letter: { fi: 'A', en: 'M' }, start: 360, duration: 480, unpaidBreak: 0, color: 0, need: [3, 3, 3, 3, 3, 2, 2], max: 4, skills: {} },
  { id: 'pm', name: { fi: 'Ilta', en: 'Afternoon' }, letter: { fi: 'I', en: 'A' }, start: 840, duration: 480, unpaidBreak: 0, color: 1, need: [2, 2, 2, 2, 2, 2, 2], max: 3, skills: {} },
  { id: 'night', name: { fi: 'Yö', en: 'Night' }, letter: { fi: 'Y', en: 'N' }, start: 1320, duration: 480, unpaidBreak: 0, color: 2, need: [1, 1, 1, 1, 1, 1, 1], max: 1, skills: {} },
]

export const newEmployee = (name: string, self = false, hours: number | null = 38): Employee => ({
  id: uid(), name, self, hours, hoursMax: null, skills: [], prefs: Array.from({ length: 7 }, () => ({})), own: Array(7).fill(null),
  rotation: { mode: 'free', pattern: [], offset: null }, absences: [],
})

export const newProject = (name: string): Project => ({
  version: 1, id: uid(), name, start: addDays(mondayOf(todayISO()), 14), weeks: 6,
  shifts: defaultShifts(), skills: [], open: false, share: false, self: false, employees: [], exceptions: [], rules: { ...defaultRules }, weights: { ...defaultWeights },
  assignments: {}, locks: [], history: {}, carry: {}, generatedAt: null,
})

/** A first draft for the setup steps: the same few people every day, for the user to correct. */
export const draftProject = (name: string, open = false): Project => {
  const p = { ...newProject(name), share: open }
  if (open) return {
    ...p, weeks: 4, setup: 0, open, self: true,
    shifts: [{ id: 'open', name: { fi: 'Päivä', en: 'Day' }, letter: { fi: 'P', en: 'D' }, start: 540, duration: 480, unpaidBreak: 0, color: 3, need: [2, 2, 2, 2, 2, 0, 0], max: 2, skills: {} }],
  }
  p.shifts.forEach(s => { const n = s.id === 'night' ? 1 : 2; s.need = Array(7).fill(n); s.max = n + 1 })
  return { ...p, weeks: 4, setup: 0 }
}

/** Preset cycles; built from whichever shifts exist, earliest first. */
export const patternPresets = (shifts: Shift[]): { key: string; pattern: string[] }[] => {
  const o = [...shifts].sort((a, b) => a.start - b.start).map(s => s.id)
  const rep = (id: string, n: number) => Array<string>(n).fill(id)
  return [
    { key: 'weekly', pattern: o.flatMap(s => [...rep(s, 5), '', '']) },
    { key: 'fast', pattern: [...o.flatMap(s => rep(s, 2)), ...rep('', 4)] },
    { key: 'four', pattern: o.flatMap(s => [...rep(s, 4), '', '']) },
  ]
}

export function sampleProject(lang: 'fi' | 'en'): Project {
  const p = newProject(lang === 'fi' ? 'Esimerkkiosasto' : 'Sample ward')
  p.id = 'sample' // one example at a time: opening it again starts it over
  p.sample = true
  const lead = lang === 'fi' ? 'Vuorovastaava' : 'Shift lead'
  p.skills = [lead]
  p.shifts[0].skills = { [lead]: 1 }
  p.shifts[1].skills = { [lead]: 1 }
  // names nobody could take for a real person
  const make = (fi: string, en: string, hours: number, f: Partial<Employee> = {}) => { const e = { ...newEmployee(lang === 'fi' ? fi : en), hours, ...f }; p.employees.push(e); return e }
  const all = (sid: string, v: Pref, days = [0, 1, 2, 3, 4, 5, 6]) => (e: Employee) => days.forEach(d => (e.prefs[d][sid] = v))
  const abs = (type: AbsenceType, a: number, b: number): Absence => ({ id: uid(), type, from: addDays(p.start, a), to: addDays(p.start, b) })
  const rot = (mode: RotationMode): Rotation => ({ mode, pattern: [], offset: null })
  const L = [lead]

  all('night', -2)(make('Erkki Esimerkki', 'Dora Dummy', 38, { skills: L }))
  make('Harri Harjoitus', 'Eddie Example', 38, { rotation: rot('forward'), absences: [abs('annual', 14, 27)] })
  const h = make('Kaisa Kuviteltu', 'Freddie Fictional', 30, { skills: L }); all('pm', -1)(h); all('night', -2)(h)
  all('night', 1)(make('Keijo Keksitty', 'Ian Imaginary', 38, { rotation: rot('steady') }))
  make('Leena Luonnos', 'Max Madeup', 34, { rotation: { mode: 'pattern', pattern: patternPresets(p.shifts)[1].pattern, offset: null } })
  make('Maija Mallikas', 'Molly Mockup', 38, { skills: L, rotation: rot('forward') })
  const m = make('Niilo Nimetön', 'Norman Nobody', 20); all('night', -2)(m); m.prefs[2] = { am: -2, pm: -2, night: -2 }
  make('Olli Olematon', 'Penny Placeholder', 34, { rotation: { mode: 'pattern', pattern: patternPresets(p.shifts)[1].pattern, offset: null } })
  all('pm', 1)(make('Satu Sepitetty', 'Polly Pretend', 38, { skills: L, absences: [abs('wish', 5, 6)] }))
  make('Tiina Testaaja', 'Sam Sample', 38, { absences: [abs('parental', 21, 41)] })
  const v = make('Toni Tekaistu', 'Stan Standin', 30, { skills: L }); all('am', -1, [0, 1, 2, 3, 4])(v)
  make('Veera Vuoronen', 'Tess Tester', 0, { rotation: rot('free') })
  return p
}

/** Hours a week a fixed cycle gives on average, with nothing in its way. */
export const cycleHours = (shifts: Shift[], pattern: string[]) =>
  (7 * pattern.reduce((n, id) => { const s = shifts.find(x => x.id === id); return n + (s ? paidHours(s) : 0) }, 0)) / (pattern.length || 1)

/** Average people-hours needed vs. available per week, before any planning. */
export function capacity(p: Project) {
  const c = compile(p)
  let need = 0, most = 0
  const agreed = c.contract.reduce((a, b) => a + b, 0)
  for (let d = 0; d < c.days; d++) { need += placeHours(c, c.need, d); most += placeHours(c, c.max, d) }
  const have = c.able.reduce((a, b) => a + b, 0)
  return { need: need / p.weeks, most: most / p.weeks, have: have / p.weeks, agreed: agreed / p.weeks, slots: c.need.reduce((a, b) => a + b, 0) }
}

/** Start the next list: same team and settings, history and balances carried over. */
export function nextPeriod(p: Project): Project {
  const c = compile(p), end = addDays(p.start, p.weeks * 7), from = addDays(end, -HISTORY)
  const history: Assignments = {}, carry: Record<string, Balance> = {}
  p.employees.forEach((e, i) => {
    const row = toRow(c, i)
    const h: Record<string, string> = {}
    for (let k = c.N - HISTORY; k < c.N; k++) if (row[k] >= 0) h[fromDay(c.day0 + k - HISTORY)] = p.shifts[row[k]].id
    history[e.id] = Object.fromEntries(Object.entries(h).filter(([d]) => d >= from))
    let hours = 0, nights = 0, weekends = 0
    for (let d = 0; d < c.days; d++) {
      const s = row[d + HISTORY]
      if (s < 0) continue
      const x = timesOf(c, i, d, s)
      hours += x.paid
      if (x.night) nights++
      if (d % 7 >= 5) weekends++
    }
    const clamp = (x: number, m: number) => Math.round(Math.max(-m, Math.min(m, x)) * 10) / 10
    carry[e.id] = {
      hours: e.hours ? clamp(hours - Math.min(c.targetMax[i], Math.max(c.target[i], hours)), 40) : 0,
      nights: clamp(nights - c.expNights[i], 6),
      weekends: clamp(weekends - c.expWeekends[i], 6),
    }
  })
  return {
    ...p, id: uid(), start: end, assignments: {}, locks: [], history, carry, generatedAt: null, sample: p.sample,
    exceptions: p.exceptions.filter(x => x.date >= end), setup: undefined,
    employees: p.employees.map(e => ({
      ...e, absences: e.absences.filter(a => a.to >= end),
      rotation: e.rotation.mode === 'pattern' && e.rotation.offset !== null && e.rotation.pattern.length
        ? { ...e.rotation, offset: (e.rotation.offset + p.weeks * 7) % e.rotation.pattern.length } : e.rotation,
    })),
  }
}

/* ---- untrusted input (local storage, Excel files) ---- */
type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const str = (v: unknown, max = 120) => (typeof v === 'string' ? v.slice(0, max) : '')
export const num = (v: unknown, lo: number, hi: number, dflt: number) => {
  const n = typeof v === 'number' ? v : NaN
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt
}
const safeId = (v: unknown) => { const s = str(v, 40); return /^[\w-]+$/.test(s) && !(s in {}) ? s : '' }
const both = (v: unknown, d: string) => ({ fi: str(obj(v).fi, 40) || d, en: str(obj(v).en, 40) || d })
const ROT: RotationMode[] = ['free', 'forward', 'backward', 'steady', 'pattern']
export const ABSENCES: AbsenceType[] = ['annual', 'parental', 'sick', 'study', 'other', 'unavailable', 'wish']

/** Accepts anything, returns a well-formed project or null. */
export function normalize(raw: unknown): Project | null {
  const o = obj(raw)
  if (o.version !== 1 || !isISO(o.start) || !Array.isArray(o.shifts) || !Array.isArray(o.employees)) return null
  const base = newProject(str(o.name) || 'Rundi')
  const skills = [...new Set(arr(o.skills).map(s => str(s, 40)).filter(Boolean))].slice(0, 20)
  const shifts: Shift[] = arr(o.shifts).slice(0, 6).map(obj).flatMap((s, i) => {
    const id = safeId(s.id)
    if (!id) return []
    const sk: Record<string, number> = {}
    for (const k of skills) { const n = num(obj(s.skills)[k], 0, 99, 0); if (n) sk[k] = Math.round(n) }
    const l = both(s.letter, String(i + 1))
    const need = Array.from({ length: 7 }, (_, d) => Math.round(num(arr(s.need)[d], 0, 99, 0)))
    // plans saved before there was an upper limit staffed exactly to need
    const max = Math.round(num(s.max, 1, 99, Math.max(1, ...need)))
    return [{
      id, name: both(s.name, `${i + 1}`), letter: { fi: l.fi.slice(0, 2), en: l.en.slice(0, 2) },
      start: Math.round(num(s.start, 0, 1439, 360)), duration: Math.round(num(s.duration, 60, 1440, 480)),
      unpaidBreak: Math.round(num(s.unpaidBreak, 0, 180, 0)), color: Math.round(num(s.color, 0, 5, i)),
      // openings once had a fewest and a most; now there is one number of places, the most
      need: o.open === true && Math.max(...need) < max ? need.map(n => (n ? max : 0)) : need.map(n => Math.min(n, max)), max, skills: sk,
    }]
  })
  const ids = new Set(shifts.map(s => s.id))
  const employees: Employee[] = arr(o.employees).slice(0, 300).map(obj).flatMap(e => {
    const id = safeId(e.id)
    if (!id) return []
    const r = obj(e.rotation)
    const mode = ROT.includes(r.mode as RotationMode) ? (r.mode as RotationMode) : 'free'
    return [{
      id, name: str(e.name, 80) || '?', self: e.self === true, hours: e.hours === null ? null : num(e.hours, 0, 60, 38),
      hoursMax: typeof e.hours === 'number' && typeof e.hoursMax === 'number' && e.hoursMax > e.hours ? num(e.hoursMax, 0, 60, 38) : null,
      skills: arr(e.skills).filter((s): s is string => typeof s === 'string' && skills.includes(s)),
      prefs: Array.from({ length: 7 }, (_, d) => Object.fromEntries(
        Object.entries(obj(arr(e.prefs)[d])).filter(([k, v]) => ids.has(k) && [1, 0, -1, -2].includes(v as number))) as Record<string, Pref>),
      own: Array.from({ length: 7 }, (_, d) => {
        const h = obj(arr(e.own)[d]), start = Math.round(num(h.start, 0, 1439, -1)), end = Math.round(num(h.end, 0, 2879, -1))
        return start >= 0 && end > start && end - start <= 1440 ? { start, end } : null
      }),
      rotation: {
        mode, pattern: arr(r.pattern).slice(0, 84).map(x => (typeof x === 'string' && ids.has(x) ? x : '')),
        offset: typeof r.offset === 'number' && Number.isInteger(r.offset) ? r.offset : null,
      },
      absences: arr(e.absences).slice(0, 200).map(obj).flatMap(a =>
        isISO(a.from) && isISO(a.to) && a.from <= a.to && ABSENCES.includes(a.type as AbsenceType)
          ? [{ id: safeId(a.id) || uid(), type: a.type as AbsenceType, from: a.from, to: a.to }] : []),
    }]
  })
  const people = new Set(employees.map(e => e.id))
  const table = (v: unknown): Assignments => Object.fromEntries(Object.entries(obj(v)).filter(([k]) => people.has(k)).map(([k, m]) =>
    [k, Object.fromEntries(Object.entries(obj(m)).filter(([d, s]) => isISO(d) && ids.has(s as string))) as Record<string, string>]))
  const R = obj(o.rules), d = defaultRules
  const W = obj(o.weights)
  return {
    ...base, id: safeId(o.id) || uid(), start: mondayOf(o.start), weeks: Math.round(num(o.weeks, 1, 12, 6)), skills, shifts, open: o.open === true, share: o.share === true, self: o.self === true, employees,
    exceptions: arr(o.exceptions).slice(0, 400).map(obj).flatMap(x => isISO(x.date)
      ? [{ date: x.date, need: Object.fromEntries(Object.entries(obj(x.need)).filter(([k]) => ids.has(k)).map(([k, v]) => [k, Math.round(num(v, 0, 99, 0))])) }] : []),
    rules: {
      minRest: num(R.minRest, 0, 24, d.minRest), maxConsecDays: num(R.maxConsecDays, 1, 14, d.maxConsecDays),
      maxConsecNights: num(R.maxConsecNights, 1, 14, d.maxConsecNights), nightRecovery: num(R.nightRecovery, 0, 96, d.nightRecovery),
      weeklyRest: num(R.weeklyRest, 0, 72, d.weeklyRest), maxWeekHours: num(R.maxWeekHours, 8, 100, d.maxWeekHours),
      extraHours: num(R.extraHours, 0, 40, d.extraHours), maxWeekendsInRow: num(R.maxWeekendsInRow, 0, 12, d.maxWeekendsInRow),
      holidays: R.holidays === 'normal' || R.holidays === 'closed' ? R.holidays : 'sunday',
    },
    weights: Object.fromEntries((Object.keys(defaultWeights) as WeightKey[]).map(k => [k, Math.round(num(W[k], 0, 3, defaultWeights[k]))])) as Weights,
    assignments: table(o.assignments), history: table(o.history),
    locks: arr(o.locks).filter((k): k is string => typeof k === 'string' && people.has(k.split('|')[0]) && isISO(k.split('|')[1])),
    carry: Object.fromEntries(Object.entries(obj(o.carry)).filter(([k]) => people.has(k)).map(([k, b]) =>
      [k, { hours: num(obj(b).hours, -200, 200, 0), nights: num(obj(b).nights, -50, 50, 0), weekends: num(obj(b).weekends, -50, 50, 0) }])),
    generatedAt: typeof o.generatedAt === 'string' && !Number.isNaN(Date.parse(o.generatedAt)) ? o.generatedAt : null,
    ...(o.sample === true ? { sample: true } : {}),
    ...(typeof o.setup === 'number' ? { setup: Math.round(num(o.setup, 0, 2, 0)) } : {}),
  }
}

export const daysOf = (p: Project) => Array.from({ length: p.weeks * 7 }, (_, i) => fromDay(toDay(p.start) + i))
