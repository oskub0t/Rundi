import { addDays } from '../src/engine/dates'
import { expect, it } from 'vitest'
import Excel from 'exceljs'
import { buildWorkbook, readWorkbook } from '../src/excel'
import { createSolver } from '../src/engine/solver'
import { sampleProject } from '../src/engine/model'

const planned = () => { const p = sampleProject('fi'); const s = createSolver(p, 300, 1); s.step(300); p.assignments = s.result().assignments; return p }

it('full export imports back identically', async () => {
  const p = planned(), r = await readWorkbook(await buildWorkbook(p, 'fi', true))
  expect(r.project).toEqual(p); expect(r.edits).toBe(0); expect(r.unknown).toEqual([])
})
it('hand edits on the roster sheet survive, unknown letters are reported', async () => {
  const p = planned(), wb = new Excel.Workbook()
  await wb.xlsx.load(await buildWorkbook(p, 'en', true))
  const ws = wb.worksheets[0]
  const had = p.assignments[p.employees[0].id]?.[p.start]
  ws.getCell(6, 4).value = had === 'am' ? 'n' : 'm'
  ws.getCell(7, 4).value = 'Q'
  const r = await readWorkbook((await wb.xlsx.writeBuffer()) as ArrayBuffer)
  expect(r.edits).toBe(1)
  expect(r.project.assignments[p.employees[0].id][p.start]).toBe(had === 'am' ? 'night' : 'am')
  expect(r.project.locks).toContain(`${p.employees[0].id}|${p.start}`)
  expect(r.unknown).toEqual(['Q'])
})
it('team export leaks nothing private and is refused on import', async () => {
  const p = planned()
  const buf = await buildWorkbook(p, 'fi', false), wb = new Excel.Workbook()
  await wb.xlsx.load(buf)
  expect(wb.worksheets).toHaveLength(1)
  const all = JSON.stringify(wb.worksheets[0].getSheetValues())
  for (const s of ['Perhevapaa', 'Vuosiloma', 'Toivoo']) expect(all).not.toContain(s)
  await expect(readWorkbook(buf)).rejects.toMatchObject({ reason: 'bad' })
  await expect(readWorkbook(new ArrayBuffer(10))).rejects.toMatchObject({ reason: 'unreadable' })
})

it('writes own hours as hours, adds them up and reads them back', async () => {
  const p = planned(), e = p.employees[0], thu = addDays(p.start, 3)
  e.own[3] = { start: 420, end: 960 }; p.assignments[e.id] = { [thu]: 'am' }
  const buf = await buildWorkbook(p, 'fi', true), wb = new Excel.Workbook(); await wb.xlsx.load(buf)
  const row = wb.worksheets[0].getRow(6)
  expect(row.getCell(7).value).toBe('7–16'); expect((row.getCell(3).value as { result: number }).result).toBe(9); expect((row.getCell(3).value as { formula: string }).formula).toContain('"7–16")*9')
  const r = await readWorkbook(buf); expect(r.edits).toBe(0); expect(r.unknown).toEqual([]); expect(r.project.employees[0].own[3]).toEqual({ start: 420, end: 960 })
})
