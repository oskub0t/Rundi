/**
 * One row scanner decides everything: the planner uses its cost, the checker uses its
 * issues, and the "who could take this shift" lookup compares the two. They cannot disagree.
 */
import type { Employee, Gap, ISODate, Issue, IssueKind, Pref, Project, Shift } from './types'
import { fromDay, holidayOn, toDay, weekday } from './dates'

export const HISTORY = 14
export const HARD = 1e5
const DAY = 1440
const WEEK = 7 * DAY

export type Blocked = 0 | 1 | 2 | 3 // free, absence, cannot, runs into an absence
export interface Ctx {
  p: Project
  /** days in the period */
  days: number
  /** absolute day of period start */
  day0: number
  N: number // HISTORY + days
  S: number
  start: number[]
  end: number[]
  paid: number[]
  night: boolean[]
  /** shift indexes ordered by start time */
  order: number[]
  rank: number[]
  dow: Int8Array
  need: Int16Array // [d*S+s]
  max: Int16Array // [d*S+s], 0 where the shift is not worked
  blocked: Uint8Array[] // per employee [d*S+s]
  absent: Uint8Array[] // per employee [d]: 1 leave, 2 day-off wish
  pref: Int8Array[]
  target: number[] // hours over the period incl. carry
  targetMax: number[] // the same at the top of an agreed range
  contract: number[] // hours over the period without carry
  contractMax: number[] // the same at the top of an agreed range
  weekHours: ([number, number] | null)[][] // [person][week] agreed hours, lowest and highest; null = none agreed or on leave
  able: number[] // hours over the period each person could be asked for
  expNights: number[]
  expWeekends: number[]
  capHours: number[]
  pattern: (Int8Array | null)[] // per employee [d], -2 = no opinion
  locked: Uint8Array[]
  firstStart: number
}

/** Hours of [from, from+dur) (minutes of day) inside a daily window that may wrap midnight. */
export const overlap = (from: number, dur: number, winFrom: number, winTo: number): number => {
  const w = winTo > winFrom ? winTo : winTo + DAY
  let sum = 0
  for (const k of [-DAY, 0, DAY]) sum += Math.max(0, Math.min(from + dur, w + k) - Math.max(from, winFrom + k))
  return sum
}
/** Working Hours Act 8 §: at least three hours between 23 and 06. */
export const isNight = (s: Pick<Shift, 'start' | 'duration'>) => overlap(s.start, s.duration, 23 * 60, 6 * 60) >= 180

export const paidHours = (s: Shift) => Math.max(0, s.duration - s.unpaidBreak) / 60
export const prefOf = (e: Employee, wd: number, shiftId: string): Pref => e.prefs[wd]?.[shiftId] ?? 0

export const needOn = (p: Project, day: number, s: Shift): number => Math.min(s.max, wantedOn(p, day, s))
const wantedOn = (p: Project, day: number, s: Shift): number => {
  const ex = p.exceptions.find(x => toDay(x.date) === day)
  if (ex && ex.need[s.id] !== undefined) return ex.need[s.id]
  if (holidayOn(day)) {
    if (p.rules.holidays === 'closed') return 0
    if (p.rules.holidays === 'sunday') return s.need[6] ?? 0
  }
  return s.need[weekday(day)] ?? 0
}

export const patternAt = (e: Employee, offset: number, d: number): string => {
  const L = e.rotation.pattern.length
  return e.rotation.pattern[(((d + offset) % L) + L) % L]
}

export function compile(p: Project): Ctx {
  const S = p.shifts.length, days = p.weeks * 7, day0 = toDay(p.start), N = HISTORY + days
  const E = p.employees.length
  const start = p.shifts.map(s => s.start), end = p.shifts.map(s => s.start + s.duration)
  const paid = p.shifts.map(paidHours), night = p.shifts.map(isNight)
  const order = p.shifts.map((_, i) => i).sort((a, b) => start[a] - start[b])
  const rank = order.reduce<number[]>((r, s, i) => ((r[s] = i), r), [])
  const dow = new Int8Array(N).map((_, i) => weekday(day0 - HISTORY + i))
  const need = new Int16Array(days * S)
  for (let d = 0; d < days; d++) for (let s = 0; s < S; s++) need[d * S + s] = needOn(p, day0 + d, p.shifts[s])
  // with opening hours the number per day is the number of places, and every one of them should be taken
  const max = need.map((n, k) => (n ? (p.open ? n : p.shifts[k % S].max) : 0))

  const locks = new Set(p.locks)
  const blocked: Uint8Array[] = [], absent: Uint8Array[] = [], pref: Int8Array[] = [], locked: Uint8Array[] = []
  const contract: number[] = [], contractMax: number[] = [], weekHours: Ctx['weekHours'] = [], pattern: (Int8Array | null)[] = []
  const nightW: number[] = [], weekendW: number[] = []
  // people without set hours: what a normal week could hold, given their days, wishes and leave
  const FULL_WEEK = 40, FULL_DAYS = 5
  const room: (number[] | null)[] = [], present: number[] = []

  for (const e of p.employees) {
    const b = new Uint8Array(days * S), a = new Uint8Array(days + 1), pr = new Int8Array(days * S), lk = new Uint8Array(days)
    let credited = days
    const credit = new Uint8Array(days)
    for (const ab of e.absences) {
      const from = toDay(ab.from) - day0, to = toDay(ab.to) - day0
      for (let d = Math.max(0, from); d <= Math.min(days, to); d++) {
        if (ab.type === 'wish') { if (!a[d]) a[d] = 2; continue }
        a[d] = 1
        if (ab.type !== 'unavailable' && d < days) credit[d] = 1
      }
    }
    credited -= credit.reduce((x, y) => x + y, 0)
    let nightDays = 0, weekendDays = 0
    for (let d = 0; d < days; d++) {
      const wd = weekday(day0 + d)
      let nightPull = 0, any = false
      for (let s = 0; s < S; s++) {
        const v = prefOf(e, wd, p.shifts[s].id)
        pr[d * S + s] = v
        b[d * S + s] = a[d] === 1 ? 1 : v === -2 ? 2 : a[d + 1] === 1 && end[s] > DAY ? 3 : 0
        if (!b[d * S + s]) { any = true; if (night[s]) nightPull = Math.max(nightPull, v > 0 ? 2.5 : v < 0 ? 0.4 : 1) }
      }
      nightDays += nightPull // people who like nights get a larger share, people who avoid them a smaller one
      if (any && wd >= 5) weekendDays++
      if (locks.has(`${e.id}|${fromDay(day0 + d)}`)) lk[d] = 1
    }
    blocked.push(b); absent.push(a); pref.push(pr); locked.push(lk)
    const lo = e.hours ?? 0, hi = Math.max(lo, e.hoursMax ?? lo)
    contract.push((lo * credited) / 7)
    contractMax.push((hi * credited) / 7)
    weekHours.push(Array.from({ length: p.weeks }, (_, wk) => {
      const here = 7 - credit.subarray(wk * 7, wk * 7 + 7).reduce((x, y) => x + y, 0)
      return e.hours && here > 2 ? [(lo * here) / 7, (hi * here) / 7] : null // Mon-Fri off is a week off
    }))
    nightW.push(nightDays / days)
    weekendW.push(weekendDays / days)
    present.push(credited)
    room.push(e.hours !== null ? null : Array.from({ length: p.weeks }, (_, wk) => {
      const best = Array.from({ length: 7 }, (_, j) => {
        const d = wk * 7 + j
        let h = 0
        if (!a[d]) for (let s = 0; s < S; s++) if (max[d * S + s] && !b[d * S + s]) h = Math.max(h, paid[s])
        return h
      }).sort((x, y) => y - x).slice(0, FULL_DAYS).reduce((x, y) => x + y, 0)
      return e.self ? best : Math.min(best, FULL_WEEK, p.rules.maxWeekHours)
    }))

    if (e.rotation.mode === 'pattern' && e.rotation.pattern.length) {
      const pt = new Int8Array(days)
      for (let d = 0; d < days; d++) pt[d] = p.shifts.findIndex(s => s.id === patternAt(e, e.rotation.offset ?? 0, d))
      pattern.push(pt)
    } else pattern.push(null)
  }

  // a fixed cycle sets its own hours
  pattern.forEach((pt, i) => {
    if (!pt || !room[i]) return
    room[i] = room[i]!.map((_, wk) => { let h = 0; for (let d = wk * 7; d < wk * 7 + 7; d++) if (pt[d] >= 0 && !blocked[i][d * S + pt[d]]) h += paid[pt[d]]; return h })
    contract[i] = room[i]!.reduce((x, y) => x + y, 0)
  })
  // week by week, whatever is left under the most people per shift is split evenly;
  // someone who can take only part of an even share leaves the rest to the others
  const able = contractMax.map((h, i) => (room[i] ? room[i]!.reduce((x, y) => x + y, 0) : h))
  const sharing = room.flatMap((r, i) => (r && !pattern[i] ? [i] : []))
  for (let wk = 0; wk < p.weeks && sharing.length; wk++) {
    let left = 0
    for (let k = wk * 7 * S; k < (wk + 1) * 7 * S; k++) left += max[k] * paid[k % S]
    room.forEach((r, i) => { if (!sharing.includes(i)) left -= r ? r[wk] : contract[i] / p.weeks })
    const order = [...sharing].sort((x, y) => room[x]![wk] - room[y]![wk])
    order.forEach((i, k) => {
      const mine = Math.max(0, Math.min(room[i]![wk], left / (order.length - k)))
      contract[i] += mine; left -= mine
    })
  }
  p.employees.forEach((e, i) => {
    const h = e.hours ?? (present[i] ? (contract[i] * 7) / present[i] : 0)
    nightW[i] *= h; weekendW[i] *= h
  })

  room.forEach((r, i) => { if (r) contractMax[i] = contract[i] })

  let nights = 0, weekends = 0
  for (let d = 0; d < days; d++) for (let s = 0; s < S; s++) {
    if (night[s]) nights += need[d * S + s]
    if (weekday(day0 + d) >= 5) weekends += need[d * S + s]
  }
  const share = (w: number[], total: number, i: number) => {
    const sum = w.reduce((x, y) => x + y, 0)
    return sum ? (total * w[i]) / sum : 0
  }
  const carry = (i: number) => p.carry[p.employees[i].id] ?? { hours: 0, nights: 0, weekends: 0 }
  const range = Array.from({ length: E }, (_, i) => i)
  return {
    p, days, day0, N, S, start, end, paid, night, order, rank, dow, need, max, blocked, absent, pref, locked, contract, contractMax, weekHours, able, pattern,
    targetMax: range.map(i => Math.max(0, contractMax[i] - carry(i).hours)),
    target: range.map(i => Math.max(0, contract[i] - carry(i).hours)),
    // zero contract hours = on call: no period cap, only the weekly one. Without set hours: five days a week.
    capHours: range.map(i => p.employees[i].hours === null ? (pattern[i] ? Infinity : able[i])
      : contractMax[i] > 0 ? Math.max(contractMax[i], contractMax[i] - carry(i).hours) + p.rules.extraHours * p.weeks : Infinity),
    expNights: range.map(i => Math.max(0, share(nightW, nights, i) - carry(i).nights)),
    expWeekends: range.map(i => Math.max(0, share(weekendW, weekends, i) - carry(i).weekends)),
    firstStart: S ? Math.min(...start) : 0,
  }
}

export function toRow(c: Ctx, e: number): Int8Array {
  const row = new Int8Array(c.N).fill(-1), id = c.p.employees[e].id
  const idx = new Map(c.p.shifts.map((s, i) => [s.id, i]))
  const put = (m: Record<ISODate, string> | undefined, lo: number, hi: number) => {
    if (m) for (const [date, sid] of Object.entries(m)) {
      const i = toDay(date) - c.day0 + HISTORY
      const s = idx.get(sid)
      if (i >= lo && i < hi && s !== undefined) row[i] = s
    }
  }
  put(c.p.history[id], 0, HISTORY)
  put(c.p.assignments[id], HISTORY, c.N)
  return row
}

type Report = (kind: IssueKind, i: number, value: number) => void

/** Cost of one person's whole row. Every rule broken adds HARD; everything else is a soft cost. */
export function scanRow(c: Ctx, e: number, row: Int8Array, report?: Report): number {
  const { p, N, S, start, end, paid, night } = c
  // someone on a fixed cycle works that cycle: its own rhythm and weekend share are not faults
  const cyclic = !!c.pattern[e] && p.weights.rotation > 0
  const r = p.rules, w = cyclic ? { ...p.weights, rhythm: 0, fairness: 0, hours: p.weights.hours / 2 } : p.weights
  const B = c.blocked[e], A = c.absent[e], P = c.pref[e], pt = c.pattern[e]
  const mode = p.employees[e].rotation.mode, self = p.employees[e].self
  let hard = 0, soft = 0
  const bad = (k: IssueKind, i: number, v: number) => { hard++; if (report) report(k, i, v) }

  let lastEnd = -1e9, lastIdx = -99, last = -1
  let run = 0, nightRun = 0, hours = 0, nights = 0, weekendShifts = 0
  let weekHours = 0, weekRest = 0, weekendRun = 0
  let prevWeekLead = -1, weekLead = -1
  const horizon = N * DAY + c.firstStart

  // Rest is credited to the week it starts in. A later week gets the part inside it, or full
  // credit when the rest is long enough for both weeks and at least 24 h falls in the later one
  // (Working Hours Act 27 §: 35 h on average over 14 days, never under 24 h).
  const restIn = (from: number, to: number, wk: number) => {
    const a = wk * WEEK, b = a + WEEK
    if (from >= a && from < b) return to - from
    const inside = Math.min(to, b) - Math.max(from, a)
    const full = r.weeklyRest * 60
    return from < a && inside >= DAY && to - from >= 2 * full ? Math.max(inside, full) : inside
  }

  for (let i = 0; i < N; i++) {
    const s = row[i], live = i >= HISTORY, wk = (i / 7) | 0, wd = i % 7
    if (wd === 0) { weekHours = 0; weekRest = 0; prevWeekLead = weekLead >= 0 ? weekLead : prevWeekLead; weekLead = -1 }

    if (s >= 0) {
      const from = i * DAY + start[s], gap = from - lastEnd, d = i - HISTORY
      weekRest = Math.max(weekRest, restIn(lastEnd, from, wk))
      run = lastIdx === i - 1 ? run + 1 : 1
      const nr = nightRun
      nightRun = night[s] ? (lastIdx === i - 1 && last >= 0 && night[last] ? nightRun + 1 : 1) : 0
      weekHours += paid[s]
      if (live) {
        hours += paid[s]
        if (night[s]) nights++
        if (wd >= 5) weekendShifts++
        const k = d * S + s
        if (B[k]) bad(B[k] === 2 ? 'cannot' : 'absence', i, 0)
        if (A[d] === 2) soft += 25 * Math.max(1, w.prefs)
        if (self) {
          // no working-time limits for the self-employed; two shifts still cannot overlap,
          // and short nights and long runs are avoided when there is a choice
          if (gap < 0) bad('rest', i, gap / 60)
          else if (gap < 11 * 60) soft += 40
          if (run > 5) soft += 10
        } else {
        if (gap < r.minRest * 60) bad('rest', i, gap / 60)
        if (run > r.maxConsecDays) bad('streak', i, run)
        if (nightRun > r.maxConsecNights) bad('nights', i, nightRun)
        if (nr > 0 && !(night[s] && nightRun > 1) && gap < r.nightRecovery * 60 && gap >= r.minRest * 60) bad('recovery', i, gap / 60)
        if (weekHours > r.maxWeekHours + 1e-9) bad('weekHours', i, weekHours)
        }

        const v = P[k]
        if (v) soft += w.prefs * (v > 0 ? -4 : 12)

        if (w.rotation && last >= 0 && i - lastIdx <= 4 && last !== s) {
          if (mode === 'steady') soft += w.rotation * 8
          else if (mode === 'forward' || mode === 'backward') {
            if (weekLead >= 0) soft += w.rotation * 6
            const step = c.rank[s] - c.rank[last]
            if (mode === 'forward' ? step < 0 && !night[last] : step > 0 && !(night[s] && c.rank[last] === 0)) soft += w.rotation * 6
          }
        }
        if (w.rhythm && last >= 0) {
          const off = i - lastIdx - 1
          if (off === 1) soft += w.rhythm * 5
        }
      }
      if (weekLead < 0) {
        weekLead = s
        if (live && w.rotation && prevWeekLead === s && (mode === 'forward' || mode === 'backward')) soft += w.rotation * 8
      }
      lastEnd = i * DAY + end[s]; lastIdx = i; last = s
    } else {
      if (live && w.rhythm && lastIdx === i - 1 && run === 1 && i - 1 >= HISTORY) soft += w.rhythm * 5
      if (lastIdx !== i - 1) run = 0
    }

    if (live && pt && w.rotation) {
      const want = pt[i - HISTORY]
      if (want !== s && !(A[i - HISTORY] === 1)) soft += w.rotation * 9
    }

    if (wd === 6) {
      const sat = row[i - 1] >= 0, sun = s >= 0
      weekendRun = sat || sun ? weekendRun + 1 : 0
      if (i >= HISTORY) {
        if (sat !== sun) soft += w.rhythm * 6
        if (!self && r.maxWeekendsInRow && weekendRun > r.maxWeekendsInRow) bad('weekends', sun ? i : i - 1, weekendRun)
        // look ahead for the rest that follows the week's last shift
        let next = horizon
        for (let j = i + 1; j < N; j++) if (row[j] >= 0) { next = j * DAY + start[row[j]]; break }
        weekRest = Math.max(weekRest, restIn(lastEnd, next, wk))
        if (!self && weekRest < r.weeklyRest * 60) bad('weekRest', i, weekRest / 60)
      }
    }
  }

  // on call (0 h) stays a last resort even with an upper limit; inside a range only a light pull to the middle
  const lo = c.target[e], hi = c.contract[e] ? c.targetMax[e] : lo
  const dev = hours < lo ? hours - lo : hours > hi ? hours - hi : 0
  if (hi > lo) soft += w.hours * 0.01 * (hours - (lo + hi) / 2) ** 2
  soft += w.hours * 0.12 * dev * dev * (dev > 0 ? 1.3 : 1)
  if (hours > c.capHours[e] + 1e-9) bad('overtime', N - 1, hours - c.contractMax[e])
  soft += w.fairness * 4 * (nights - c.expNights[e]) ** 2
  soft += w.fairness * 4 * (weekendShifts - c.expWeekends[e]) ** 2
  return hard * HARD + soft
}

export function rowIssues(c: Ctx, e: number, row: Int8Array): Issue[] {
  const out: Issue[] = []
  scanRow(c, e, row, (kind, i, value) => out.push({ kind, employeeId: c.p.employees[e].id, date: fromDay(c.day0 + i - HISTORY), value }))
  return out
}

export type Reason = IssueKind | 'busy' | null
/** Why a person could not take shift s on day d (null = could, without breaking anything new). */
export function whyNot(c: Ctx, e: number, row: Int8Array, d: number, s: number, ignoreBusy = false): Reason {
  const b = c.blocked[e][d * c.S + s]
  if (b) return b === 2 ? 'cannot' : 'absence'
  const i = d + HISTORY, prev = row[i]
  if (prev >= 0 && !ignoreBusy) return 'busy'
  const count = () => { const m = new Map<IssueKind, number>(); scanRow(c, e, row, k => m.set(k, (m.get(k) ?? 0) + 1)); return m }
  const before = count()
  row[i] = s
  const after = count()
  row[i] = prev
  for (const [k, n] of after) if (n > (before.get(k) ?? 0)) return k
  return null
}

export function counts(c: Ctx, rows: Int8Array[]): Int16Array {
  const n = new Int16Array(c.days * c.S)
  for (const row of rows) for (let d = 0; d < c.days; d++) { const s = row[d + HISTORY]; if (s >= 0) n[d * c.S + s]++ }
  return n
}

export function skillCount(c: Ctx, rows: Int8Array[], d: number, s: number, skill: string): number {
  return rows.reduce((n, row, e) => n + (row[d + HISTORY] === s && c.p.employees[e].skills.includes(skill) ? 1 : 0), 0)
}

export function findGaps(c: Ctx, rows: Int8Array[]): Gap[] {
  const n = counts(c, rows), out: Gap[] = []
  for (let d = 0; d < c.days; d++) for (const s of c.order) {
    const need = c.need[d * c.S + s], date = fromDay(c.day0 + d), shiftId = c.p.shifts[s].id
    const missing = need - n[d * c.S + s]
    if (missing > 0) out.push({ date, shiftId, missing })
    for (const [skill, k] of Object.entries(c.p.shifts[s].skills)) {
      const lack = Math.min(k, need) - skillCount(c, rows, d, s, skill)
      if (lack > 0) out.push({ date, shiftId, missing: lack, skill })
    }
  }
  return out
}
