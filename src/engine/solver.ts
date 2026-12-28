/**
 * Greedy start, then simulated annealing over single cells, targeted gap filling and
 * swaps of 1-7 day blocks between two people. Broken rules cost more than any gap, so the
 * planner leaves a shift open rather than break one; people can still override by hand.
 */
import type { Assignments, Project } from './types'
import { compile, coverage, eachHit, HARD, HISTORY, presence, scanRow, sliceOf, toRow, patternAt, type Ctx } from './rules'
import { fromDay } from './dates'

// Between the fewest and the most people a shift can take, extra hands cost next to nothing:
// they are used when someone would otherwise fall short of their hours. Above the most: never.
const UNDER = 1000, UNDER_SQ = 150, OVER = HARD, EXTRA = 3, SKILL = 500

export interface Progress { t: number; filled: number; needed: number; cost: number }
export interface SolveResult { assignments: Assignments; offsets: Record<string, number>; iterations: number; cost: number }

const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/** Give everyone on an "auto" pattern the starting point that best matches what is still needed. */
export function choosePatternOffsets(p: Project): Record<string, number> {
  const c = compile(p), left = Array.from(c.need), out: Record<string, number> = {}
  const idx = new Map(p.shifts.map((s, i) => [s.id, i]))
  const auto = p.employees.filter(e => e.rotation.mode === 'pattern' && e.rotation.pattern.length)
  // people with a fixed starting point claim their shifts first
  auto.sort((a, b) => Number(a.rotation.offset === null) - Number(b.rotation.offset === null))
  for (const e of auto) {
    const ei = p.employees.indexOf(e), L = e.rotation.pattern.length
    let best = e.rotation.offset ?? 0, bestScore = -Infinity
    const cells = (off: number) => {
      const r: number[] = []
      for (let d = 0; d < c.days; d++) {
        const s = idx.get(patternAt(e, off, d))
        if (s !== undefined && !c.blocked[ei][d * c.S + s]) r.push(d * c.S + s)
      }
      return r
    }
    if (e.rotation.offset === null) for (let off = 0; off < L; off++) {
      const score = cells(off).reduce((n, k) => n + (left[k] > 0 ? 1 + left[k] / 10 : -1), 0)
      if (score > bestScore) { bestScore = score; best = off }
    }
    for (const k of cells(best)) left[k]--
    out[e.id] = best
  }
  return out
}

export interface Runner { step: (ms: number) => Progress; result: () => SolveResult }

export function createSolver(input: Project, budgetMs: number, seed = 1, clock: () => number = () => performance.now()): Runner {
  const offsets = choosePatternOffsets(input)
  const p: Project = {
    ...input,
    employees: input.employees.map(e => (e.id in offsets ? { ...e, rotation: { ...e.rotation, offset: offsets[e.id] } } : e)),
  }
  const c: Ctx = compile(p), { S, days } = c, E = p.employees.length, rand = rng(seed)
  const pick = (n: number) => (rand() * n) | 0

  // keep history and locked cells, clear the rest
  const rows = p.employees.map((_, e) => {
    const row = toRow(c, e)
    for (let d = 0; d < days; d++) if (!c.locked[e][d]) row[d + HISTORY] = -1
    return row
  })
  const cost = rows.map((r, e) => scanRow(c, e, r))

  const n = new Int16Array(days * c.M) // people present, slice by slice
  const skills: { s: number; k: number; has: boolean[]; n: Int16Array }[] = []
  p.shifts.forEach((sh, s) => { for (const [name, k] of Object.entries(sh.skills)) if (k > 0) skills.push({ s, k, has: p.employees.map(e => e.skills.includes(name)), n: new Int16Array(days) }) })
  /** Adds or takes away a person and returns the change in cost. */
  const bump = (e: number, d: number, s: number, by: number): number => {
    let delta = 0
    eachHit(c, e, d, s, (cell, h) => {
      delta -= cellCost(cell)
      const at = sliceOf(c, cell)
      for (const q of h.q) n[at + q] += by
      if (h.main) for (const q of skills) if (q.s === s && q.has[e]) q.n[d] += by
      delta += cellCost(cell)
    })
    return delta
  }
  const cellCost = (cell: number): number => {
    const d = (cell / S) | 0, s = cell % S, need = c.need[cell], max = c.max[cell], cuts = c.slices[s], at = sliceOf(c, cell)
    let v = 0, over = 0
    for (let i = 0; i < cuts.length; i++) {
      const k = n[at + i], diff = need - k
      v += cuts[i].share * (diff > 0 ? UNDER * diff + UNDER_SQ * diff * diff : EXTRA * diff * diff)
      if (k - max > over) over = k - max
    }
    if (over > 0) v += OVER * over
    for (const q of skills) if (q.s === s) v += SKILL * Math.max(0, Math.min(q.k, need) - q.n[d])
    return v
  }
  rows.forEach((r, e) => { for (let d = 0; d < days; d++) bump(e, d, r[d + HISTORY], 1) })

  let total = cost.reduce((a, b) => a + b, 0)
  for (let k = 0; k < days * S; k++) total += cellCost(k)

  // agreed own hours go in first and the shifts are filled around them
  c.own.forEach((own, e) => { if (own) for (let d = 0; d < days; d++) {
    const s = own[d % 7]?.s ?? -1, i = d + HISTORY
    if (s < 0 || rows[e][i] >= 0 || c.locked[e][d] || c.blocked[e][d * S + s] || !c.max[d * S + s]) continue
    rows[e][i] = s
    const rc = scanRow(c, e, rows[e]), delta = rc - cost[e] + bump(e, d, s, 1)
    if (delta < HARD / 2) { cost[e] = rc; total += delta } else { rows[e][i] = -1; bump(e, d, s, -1) }
  } })

  /** Greedy pass: scarcest shifts first, cheapest legal person each time. */
  const slots: number[] = []
  for (let k = 0; k < days * S; k++) if (c.need[k] > 0) slots.push(k)
  const free = (k: number) => { let m = 0; for (let e = 0; e < E; e++) if (!c.blocked[e][k]) m++; return m - c.need[k] }
  slots.sort((a, b) => ((a / S) | 0) - ((b / S) | 0) || free(a) - free(b))
  for (const k of slots) {
    const d = (k / S) | 0, s = k % S, i = d + HISTORY
    while (presence(c, n, k)[0] < c.need[k]) {
      let be = -1, bd = Infinity
      for (let e = 0; e < E; e++) {
        const row = rows[e]
        if (row[i] >= 0 || c.locked[e][d] || c.blocked[e][k]) continue
        row[i] = s
        let delta = scanRow(c, e, row) - cost[e]
        row[i] = -1
        if (delta >= HARD / 2) continue
        for (const q of skills) if (q.s === s && q.has[e] && q.n[d] < q.k) delta -= SKILL
        if (delta < bd) { bd = delta; be = e }
      }
      if (be < 0) break
      const extra = bump(be, d, s, 1)
      if (extra > HARD / 2) { bump(be, d, s, -1); break } // only part of the shift is open, the rest is full
      rows[be][i] = s; total += extra - cost[be]; cost[be] = scanRow(c, be, rows[be]); total += cost[be]
    }
  }

  let best = rows.map(r => r.slice()), bestTotal = total, iterations = 0
  const saveBest = () => { if (total < bestTotal - 1e-6) { bestTotal = total; best = rows.map(r => r.slice()) } }

  const accept = (delta: number, T: number) => delta <= 0 || rand() < Math.exp(-delta / T)

  const setCell = (e: number, d: number, s: number, T: number) => {
    const i = d + HISTORY, old = rows[e][i]
    if (old === s || c.locked[e][d] || (s >= 0 && c.blocked[e][d * S + s])) return
    rows[e][i] = s
    const moved = bump(e, d, old, -1) + bump(e, d, s, 1), rc = scanRow(c, e, rows[e]), delta = moved + rc - cost[e]
    if (accept(delta, T)) { cost[e] = rc; total += delta; if (delta < 0) saveBest() }
    else { rows[e][i] = old; bump(e, d, s, -1); bump(e, d, old, 1) }
  }

  const swapBlock = (a: number, b: number, d: number, len: number, T: number) => {
    if (a === b) return
    const to = Math.min(days, d + len), ra = rows[a], rb = rows[b]
    let differs = false
    for (let x = d; x < to; x++) {
      const sa = ra[x + HISTORY], sb = rb[x + HISTORY]
      if (sa === sb) continue
      if (c.locked[a][x] || c.locked[b][x] || (sa >= 0 && c.blocked[b][x * S + sa]) || (sb >= 0 && c.blocked[a][x * S + sb])) return
      differs = true
    }
    if (!differs) return
    const swap = () => { for (let x = d; x < to; x++) { const i = x + HISTORY, t = ra[i]; ra[i] = rb[i]; rb[i] = t } }
    if (c.own[a] || c.own[b]) { // hours may differ between the two, so presence is counted again
      const move = () => {
        let v = 0
        for (let x = d; x < to; x++) { const i = x + HISTORY; if (ra[i] !== rb[i]) v += bump(a, x, ra[i], -1) + bump(b, x, rb[i], -1) + bump(a, x, rb[i], 1) + bump(b, x, ra[i], 1) }
        swap()
        return v
      }
      const moved = move(), ca = scanRow(c, a, ra), cb = scanRow(c, b, rb), delta = moved + ca + cb - cost[a] - cost[b]
      if (accept(delta, T)) { cost[a] = ca; cost[b] = cb; total += delta; if (delta < 0) saveBest() } else move()
      return
    }
    // headcount is unchanged by a swap; only skills can move
    const skillSum = () => { let v = 0; for (const q of skills) for (let x = d; x < to; x++) v += SKILL * Math.max(0, Math.min(q.k, c.need[x * S + q.s]) - q.n[x]); return v }
    const skillMove = () => { for (const q of skills) if (q.has[a] !== q.has[b]) for (let x = d; x < to; x++) {
      const A = ra[x + HISTORY] === q.s, B = rb[x + HISTORY] === q.s
      if (A !== B) q.n[x] += (A ? q.has[a] : q.has[b]) ? 1 : -1
    } }
    const s0 = skills.length ? skillSum() : 0
    swap()
    if (skills.length) skillMove()
    const ca = scanRow(c, a, ra), cb = scanRow(c, b, rb)
    const delta = ca + cb - cost[a] - cost[b] + (skills.length ? skillSum() - s0 : 0)
    if (accept(delta, T)) { cost[a] = ca; cost[b] = cb; total += delta; if (delta < 0) saveBest() }
    else { swap(); if (skills.length) skillMove() }
  }

  const needed = c.need.reduce((a, b) => a + b, 0)
  let spent = 0
  const T0 = 90, T1 = 0.6

  return {
    step(ms) {
      const from = clock()
      if (E && S) while (clock() - from < ms) {
        const T = T0 * Math.pow(T1 / T0, Math.min(1, (spent + clock() - from) / budgetMs))
        for (let k = 0; k < 200; k++) {
          iterations++
          const m = rand()
          if (m < 0.5) swapBlock(pick(E), pick(E), pick(days), 1 + (rand() < 0.5 ? 0 : pick(7)), T)
          else if (m < 0.7 && slots.length) {
            const slot = slots[pick(slots.length)]
            if (presence(c, n, slot)[0] < c.need[slot]) setCell(pick(E), (slot / S) | 0, slot % S, T)
          } else setCell(pick(E), pick(days), pick(S + 1) - 1, T)
        }
      }
      spent += clock() - from
      let filled = 0
      const bn = coverage(c, best)
      for (let k = 0; k < days * S; k++) filled += Math.min(presence(c, bn, k)[0], c.need[k])
      return { t: Math.min(1, spent / budgetMs), filled, needed, cost: bestTotal }
    },
    result() {
      const assignments: Assignments = {}
      best.forEach((r, e) => {
        const m: Record<string, string> = {}
        for (let d = 0; d < days; d++) { const s = r[d + HISTORY]; if (s >= 0) m[fromDay(c.day0 + d)] = p.shifts[s].id }
        assignments[p.employees[e].id] = m
      })
      return { assignments, offsets, iterations, cost: bestTotal }
    },
  }
}
