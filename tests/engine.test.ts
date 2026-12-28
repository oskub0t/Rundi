import { describe, expect, it } from 'vitest'
import { createSolver } from '../src/engine/solver'
import { draftProject, newEmployee, newProject, nextPeriod, normalize, sampleProject, patternPresets } from '../src/engine/model'
import { analyse, candidates } from '../src/engine/analytics'
import { compile, isNight, rowIssues, toRow, whyNot } from '../src/engine/rules'
import { addDays, holidayOn, isoWeek, mondayOf, toDay } from '../src/engine/dates'
import type { Project } from '../src/engine/types'

const solve = (p: Project, ms = 1500) => {
  const r = createSolver(p, ms, 7); r.step(ms)
  const { assignments, offsets, iterations } = r.result()
  return { iterations, p: { ...p, assignments, employees: p.employees.map(e => (e.id in offsets ? { ...e, rotation: { ...e.rotation, offset: offsets[e.id] } } : e)) } }
}
const manual = (cells: Record<number, string>, tweak: (p: Project) => void = () => {}) => {
  const p = newProject('t'); p.start = '2027-02-01'; p.weeks = 2
  const e = newEmployee('X'); p.employees = [e]
  p.assignments = { [e.id]: Object.fromEntries(Object.entries(cells).map(([d, s]) => [addDays(p.start, Number(d)), s])) }
  tweak(p)
  const c = compile(p); return { p, c, e, kinds: rowIssues(c, 0, toRow(c, 0)).map(i => i.kind) }
}

describe('dates', () => {
  it('knows Finnish holidays', () => {
    expect(holidayOn(toDay('2027-03-26'))?.en).toBe('Good Friday')
    expect(holidayOn(toDay('2027-05-06'))?.en).toBe('Ascension Day')
    expect(holidayOn(toDay('2027-06-26'))?.en).toBe('Midsummer Day')
    expect(holidayOn(toDay('2027-11-06'))?.en).toBe('All Saints’ Day')
    expect(holidayOn(toDay('2027-06-15'))).toBeUndefined()
  })
  it('weeks', () => { expect(mondayOf('2027-01-01')).toBe('2026-12-28'); expect(isoWeek('2026-12-28')).toBe(53); expect(isoWeek('2027-01-04')).toBe(1) })
})

describe('rules', () => {
  it('night definition: three hours between 23 and 06', () => {
    expect(isNight({ start: 1320, duration: 480 })).toBe(true)
    expect(isNight({ start: 840, duration: 480 })).toBe(false)
    expect(isNight({ start: 1080, duration: 480 })).toBe(true) // 18-02
    expect(isNight({ start: 180, duration: 480 })).toBe(true) // 03-11
    expect(isNight({ start: 240, duration: 480 })).toBe(false) // 04-12
  })
  it('flags an 8 h turnaround from afternoon to morning', () => expect(manual({ 0: 'pm', 1: 'am' }).kinds).toEqual(['rest']))
  it('accepts the forward one', () => expect(manual({ 0: 'am', 1: 'pm' }).kinds).toEqual([]))
  it('flags a sixth day and a sixth night', () => {
    expect(manual({ 0: 'am', 1: 'am', 2: 'am', 3: 'am', 4: 'am', 5: 'am' }).kinds).toEqual(['streak'])
    expect(manual({ 0: 'night', 1: 'night', 2: 'night', 3: 'night', 4: 'night', 5: 'night' }, p => { p.rules.maxConsecDays = 7 }).kinds).toContain('nights')
  })
  it('one Sunday off after six mornings is a full weekly rest; none is not', () => {
    const six = { 0: 'am', 1: 'am', 2: 'am', 3: 'am', 4: 'am', 5: 'am' }
    const loose = (p: Project) => { p.rules.maxConsecDays = 14; p.rules.maxWeekHours = 60; p.rules.extraHours = 40 }
    expect(manual({ ...six, 7: 'am' }, loose).kinds).toEqual([])
    expect(manual({ ...six, 6: 'am', 7: 'am' }, loose).kinds).toContain('weekRest')
  })
  it('night shift may not run into leave', () => {
    const { kinds } = manual({ 0: 'night' }, p => { p.employees[0].absences = [{ id: 'a', type: 'annual', from: '2027-02-02', to: '2027-02-03' }] })
    expect(kinds).toEqual(['absence'])
  })
  it('history counts across the boundary', () => {
    const { kinds } = manual({ 0: 'am' }, p => { p.history = { [p.employees[0].id]: { '2027-01-31': 'pm' } } })
    expect(kinds).toEqual(['rest'])
  })
  it('leaves the self-employed free of working-time limits, but not of overlaps or their own no', () => {
    const own = (p: Project) => { p.employees[0].self = true; p.rules.extraHours = 40 }
    expect(manual({ 0: 'pm', 1: 'am', 2: 'am', 3: 'am', 4: 'am', 5: 'am', 6: 'am', 7: 'am', 8: 'am' }, own).kinds).toEqual([])
    expect(manual({ 0: 'night', 1: 'am' }, p => { own(p); p.shifts[0].start = 300 }).kinds).toEqual(['rest'])
    expect(manual({ 0: 'am' }, p => { own(p); p.employees[0].prefs[0].am = -2 }).kinds).toEqual(['cannot'])
  })
  it('explains why someone cannot take a shift', () => {
    const { c } = manual({ 0: 'pm' })
    expect(whyNot(c, 0, toRow(c, 0), 1, 0)).toBe('rest')
    expect(whyNot(c, 0, toRow(c, 0), 1, 1)).toBeNull()
  })
})

describe('planner', () => {
  const s = solve(sampleProject('fi'))
  const a = analyse(s.p)
  it('never breaks a rule', () => expect(a.issues).toEqual([]))
  it('fills the sample list', () => { console.log('filled', a.filled, a.needed, 'it', s.iterations, a.fairness, a.prefScore); expect(a.filled / a.needed).toBeGreaterThan(0.97) })
  it('never goes over the most people a shift can take', () => { a.daily.forEach(d => d.have.forEach((h, i) => expect(h).toBeLessThanOrEqual(d.max[i]))); expect(a.over).toEqual([]) })
  it('goes up to the most when people are short of hours', () => {
    const p = newProject('x'); p.weeks = 2
    p.shifts = p.shifts.slice(0, 1); p.shifts[0].need = [1, 1, 1, 1, 1, 0, 0]
    p.employees = [1, 2, 3, 4].map(i => ({ ...newEmployee('P' + i), hours: 40 }))
    for (const max of [1, 2, 3]) {
      p.shifts[0].max = max
      const q = analyse(solve(p, 300).p)
      expect(q.daily.map(d => d.have[0])).toEqual([...Array(5).fill(max), 0, 0, ...Array(5).fill(max), 0, 0])
    }
  })
  it('reports a shift that was overfilled by hand', () => {
    const p = newProject('x'); p.shifts[2].max = 1
    p.employees = [newEmployee('A'), newEmployee('B')]
    p.assignments = Object.fromEntries(p.employees.map(e => [e.id, { [p.start]: 'night' }]))
    expect(analyse(p).over).toEqual([{ date: p.start, shiftId: 'night', extra: 1 }])
  })
  it('keeps locks, even ones that break rules', () => {
    const p = sampleProject('fi'), e = p.employees[0], d = p.start
    p.assignments = { [e.id]: { [d]: 'night' } }; p.locks = [`${e.id}|${d}`, `${p.employees[1].id}|${d}`]
    const q = solve(p, 300).p
    expect(q.assignments[e.id][d]).toBe('night')
    expect(q.assignments[p.employees[1].id][d]).toBeUndefined()
  })
  it('leaves shifts open instead of breaking rules when there are too few people', () => {
    const p = sampleProject('en'); p.employees = p.employees.slice(0, 4)
    const q = analyse(solve(p, 400).p)
    expect(q.issues).toEqual([]); expect(q.gaps.length).toBeGreaterThan(20)
    const g = q.gaps[0], c = candidates(q, g.date, g.shiftId)
    expect(c.can.length + c.stopped.reduce((n, x) => n + x[1], 0)).toBe(4)
  })
  it('carries history into the next period without boundary violations', () => {
    const next = nextPeriod(s.p)
    expect(next.start).toBe(addDays(s.p.start, 42))
    expect(analyse(solve(next, 500).p).issues).toEqual([])
  })
  it('a full pattern crew follows its pattern', () => {
    const p = newProject('x'); p.weeks = 4
    p.shifts.forEach(x => (x.need = [1, 1, 1, 1, 1, 1, 1])); p.rules.maxConsecDays = 6; p.rules.holidays = 'normal'; p.rules.maxWeekendsInRow = 0
    p.employees = [1, 2, 3, 4, 5].map(i => ({ ...newEmployee('P' + i), hours: 33.6, rotation: { mode: 'pattern' as const, pattern: patternPresets(p.shifts)[1].pattern, offset: null } }))
    const q = analyse(solve(p, 1500).p)
    expect(q.filled).toBe(q.needed)
    q.people.forEach(x => expect(x.rotationKept!).toBeGreaterThan(0.95))
  })
})

describe('utilization', () => {
  it('compares planned hours with the most people on every open shift', () => {
    const p = newProject('x'); p.weeks = 1; p.shifts = p.shifts.slice(0, 2)
    p.shifts[0].need = [1, 1, 0, 0, 0, 0, 0]; p.shifts[0].max = 2; p.shifts[1].need = [1, 0, 0, 0, 0, 0, 0]; p.shifts[1].max = 4; p.shifts[1].duration = 240
    p.employees = [newEmployee('A'), newEmployee('B')]
    const [x, y] = p.employees.map(e => e.id), tue = addDays(p.start, 1)
    p.assignments = { [x]: { [p.start]: 'am', [tue]: 'am' }, [y]: { [p.start]: 'pm' } }
    const u = analyse(p).utilization // 16 + 4 of 32 + 16 hours
    expect(u.total).toBeCloseTo(20 / 48); expect(u.byShift).toEqual([0.5, 0.25]); expect(u.cells[1][1]).toBeNull(); expect(u.byDay[1]).toBe(0.5); expect(u.byDay[2]).toBeNull()
  })
})
describe('opening hours', () => {
  it('fills the wanted hours up to the most people, on open days and suitable days only', () => {
    const p = draftProject('x', true)
    p.employees = ['A', 'B', 'C'].map(n => ({ ...newEmployee(n, p.self), hours: 24 }))
    p.employees[0].prefs[0].open = -2
    const q = solve(p, 500).p, a = analyse(q)
    expect(a.issues).toEqual([]); expect(a.over).toEqual([])
    expect(a.gaps.reduce((n, g) => n + g.missing, 0)).toBe(a.utilization.empty) // every empty place is reported
    expect(a.utilization.byDay.slice(5)).toEqual([null, null]); expect(a.utilization.total!).toBeGreaterThan(0.85)
    for (let w = 0; w < 4; w++) expect(q.assignments[p.employees[0].id][addDays(p.start, w * 7)]).toBeUndefined()
  })
})

describe('without weekly hours', () => {
  const team = (n: number, open: boolean, tweak: (p: Project) => void = () => {}) => {
    const p = draftProject('x', open); p.employees = Array.from({ length: n }, (_, i) => newEmployee('P' + i, p.self, null))
    tweak(p); return p
  }
  it('fills up to the most people when there is enough availability, evenly', () => {
    const a = analyse(solve(team(3, true), 600).p) // 2 places x 5 days x 8 h = 80 h a week for three
    expect(a.utilization.total).toBeGreaterThan(0.97); expect(a.over).toEqual([]); expect(a.issues).toEqual([])
    const h = a.people.map(x => x.hours); expect(Math.max(...h) - Math.min(...h)).toBeLessThanOrEqual(8)
  })
  it('gives someone with fewer suitable days less, and the others the rest', () => {
    const p = team(3, true, q => { [0, 1, 2, 3].forEach(d => (q.employees[0].prefs[d].open = -2)) })
    const c = compile(p)
    expect(c.contract.map(Math.round)).toEqual([32, 144, 144])
    const a = analyse(solve(p, 600).p); expect(a.people[0].total).toBeLessThanOrEqual(4); expect(a.utilization.total).toBeGreaterThan(0.95)
  })
  it('keeps employees at 40 hours a week and five days when shifts could take more', () => {
    const a = analyse(solve(team(3, false), 600).p)
    expect(a.issues).toEqual([]); a.people.forEach(x => { expect(x.target).toBeLessThanOrEqual(160); expect(x.hours).toBeLessThanOrEqual(176) })
  })
  it('works around people whose hours are set', () => {
    const c = compile(team(3, true, q => { q.employees[0].hours = 20 }))
    expect(c.contract.map(Math.round)).toEqual([80, 120, 120])
  })
  it('leave does not have to be worked back', () => {
    const p = team(4, true, q => { q.employees[0].absences = [{ id: 'a', type: 'annual', from: q.start, to: addDays(q.start, 13) }] })
    const t = compile(p).contract; expect(t[0]).toBeCloseTo(40); expect(t[1]).toBeCloseTo(280 / 3)
  })
})

describe('agreed hours', () => {
  it('measures each week and the period against the contract, with leave taken off', () => {
    const p = draftProject('x'); p.employees = [newEmployee('A', false, 40), newEmployee('B', false, null)]
    p.employees[0].absences = [{ id: 'a', type: 'annual', from: addDays(p.start, 14), to: addDays(p.start, 20) }]
    const id = p.employees[0].id
    p.assignments = { [id]: Object.fromEntries([0, 1, 2, 3, 4, 7, 8, 21, 22, 23, 24, 25, 26].map(d => [addDays(p.start, d), 'am'])) }
    const a = analyse(p), [x, y] = a.people
    expect(x.weekUse).toEqual([1, 0.4, null, 1.2]); expect(x.use).toBeCloseTo(104 / 120)
    expect(y.use).toBeNull(); expect(a.staffUse.total).toBeCloseTo(104 / 120); expect(a.staffUse.byWeek[2]).toBeNull()
  })
  it('anywhere inside a range is full use, and the planner stays inside it', () => {
    const p = draftProject('x', true); p.employees = [0, 1, 2].map(i => ({ ...newEmployee('P' + i, true, 20), hoursMax: 32 }))
    const a = analyse(solve(p, 600).p)
    a.people.forEach(x => { expect(x.hours).toBeGreaterThanOrEqual(80); expect(x.hours).toBeLessThanOrEqual(128); expect(x.use).toBe(1); expect(x.diff).toBe(0) })
    expect(a.utilization.total).toBe(1)
  })
  it('never plans more than five days a week on average to fill places when no hours are given', () => {
    const p = draftProject('x', true); p.shifts[0].need = Array(7).fill(3); p.shifts[0].max = 3
    p.employees = [0, 1, 2, 3].map(i => newEmployee('P' + i, true, null))
    const a = analyse(solve(p, 600).p)
    expect(a.issues).toEqual([]); a.people.forEach(x => expect(x.total).toBe(20)); expect(a.utilization.empty).toBe(4)
  })
  it('reads openings saved with a fewest and a most as places', () => {
    const p = draftProject('x', true); p.shifts[0].need = [1, 1, 1, 1, 1, 0, 0]; p.shifts[0].max = 3
    expect(normalize(JSON.parse(JSON.stringify(p)))!.shifts[0].need).toEqual([3, 3, 3, 3, 3, 0, 0])
  })
})

describe('own hours on a weekday', () => {
  // 8-16 and 16-22 with three places each; one person comes in every Thursday 10-17
  const clinic = (n: number, places = 3) => {
    const p = draftProject('x', true), day = p.shifts[0]
    Object.assign(day, { start: 480, duration: 480, need: [places, places, places, places, places, 0, 0], max: places })
    p.shifts.push({ ...structuredClone(day), id: 'eve', start: 960, duration: 360 })
    p.employees = Array.from({ length: n }, (_, i) => newEmployee('P' + i, true, null))
    p.employees[0].own[3] = { start: 600, end: 1020 }
    return p
  }
  const thursdays = (p: Project) => [0, 1, 2, 3].map(w => addDays(p.start, w * 7 + 3))
  it('plans them every week, counts the hours and never has too many in at once', () => {
    const p = clinic(9), q = solve(p, 900).p, a = analyse(q), id = p.employees[0].id
    expect(a.issues).toEqual([]); expect(a.over).toEqual([])
    thursdays(q).forEach(d => {
      expect(q.assignments[id][d]).toBe('open')
      let most = 0
      for (let m = 480; m < 1320; m += 30) most = Math.max(most, q.employees.filter(e => {
        const s = q.shifts.find(x => x.id === q.assignments[e.id]?.[d]); if (!s) return false
        const h = e.own[3] ?? { start: s.start, end: s.start + s.duration }; return h.start <= m && h.end > m
      }).length)
      expect(most).toBeLessThanOrEqual(3)
    })
    const c = a.ctx.own[0]![3]!; expect(c.paid).toBe(7)
  })
  it('reports only the hours left open', () => {
    const p = clinic(1, 1), id = p.employees[0].id, thu = addDays(p.start, 3)
    p.assignments = { [id]: { [thu]: 'open' } }
    const a = analyse(p); expect(a.people[0].hours).toBe(7)
    expect(a.gaps.filter(g => g.date === thu).map(g => [g.shiftId, g.from, g.to])).toEqual([['open', 480, 600], ['eve', 1020, 1320]])
  })
  it('gives way to an absence, and ignores the shift grid that day', () => {
    const p = clinic(4), e = p.employees[0]; e.prefs[3] = { open: -2, eve: 1 }
    e.absences = [{ id: 'a', type: 'annual', from: addDays(p.start, 3), to: addDays(p.start, 3) }]
    const q = solve(p, 500).p, got = thursdays(q).map(d => q.assignments[e.id][d]); expect(got).toEqual([undefined, 'open', 'open', 'open'])
  })
  it('shares places between openings that overlap', () => {
    const p = clinic(8); p.employees[0].own[3] = null; p.shifts[1].start = 720; p.shifts[1].duration = 480 // 8-16 and 12-20
    const q = solve(p, 900).p, a = analyse(q); expect(a.over).toEqual([])
    a.daily.forEach((_, d) => expect(a.rows.filter(r => r[d + 14] >= 0).length).toBeLessThanOrEqual(3))
  })
  it('survives saving, and drops nonsense', () => {
    const p = clinic(2); (p.employees[1].own as unknown[])[0] = { start: 900, end: 'x' }
    const q = normalize(JSON.parse(JSON.stringify(p)))!; expect(q.employees[0].own[3]).toEqual({ start: 600, end: 1020 }); expect(q.employees[1].own[0]).toBeNull()
  })
})

describe('normalize', () => {
  it('round-trips', () => { const p = sampleProject('en'); expect(normalize(JSON.parse(JSON.stringify(p)))).toEqual(p) })
  it('reads plans saved before there was an upper limit', () => {
    const p = JSON.parse(JSON.stringify(sampleProject('en'))); p.shifts.forEach((x: { max?: number }) => delete x.max)
    expect(normalize(p)!.shifts.map(x => x.max)).toEqual([3, 2, 1])
  })
  it('rejects junk and cleans hostile values', () => {
    expect(normalize({})).toBeNull(); expect(normalize(null)).toBeNull(); expect(normalize([1])).toBeNull()
    const p = JSON.parse(JSON.stringify(sampleProject('en')))
    p.weeks = 1e9; p.employees[0].hours = 'x'; p.employees[1].id = '__proto__'; p.assignments = { nope: { '2027-01-01': 'am' } }
    const q = normalize(p)!
    expect(q.weeks).toBe(12); expect(q.employees[0].hours).toBe(38); expect(q.employees).toHaveLength(11); expect(q.assignments).toEqual({})
  })
})
