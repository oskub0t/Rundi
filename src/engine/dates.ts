import type { ISODate } from './types'

const DAY = 86_400_000
/** Whole days since 1970-01-01, timezone free. */
export const toDay = (iso: ISODate): number => {
  const [y, m, d] = iso.split('-').map(Number)
  return Math.round(Date.UTC(y, m - 1, d) / DAY)
}
export const fromDay = (n: number): ISODate => new Date(n * DAY).toISOString().slice(0, 10)
export const addDays = (iso: ISODate, n: number): ISODate => fromDay(toDay(iso) + n)
/** 0 = Monday */
export const weekday = (day: number): number => (((day + 3) % 7) + 7) % 7
export const mondayOf = (iso: ISODate): ISODate => fromDay(toDay(iso) - weekday(toDay(iso)))
export const isISO = (s: unknown): s is ISODate =>
  typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(toDay(s)) && fromDay(toDay(s)) === s

export const todayISO = (): ISODate => {
  const n = new Date()
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`
}

export const isoWeek = (iso: ISODate): number => {
  const thursday = toDay(mondayOf(iso)) + 3
  const year = Number(fromDay(thursday).slice(0, 4))
  return Math.floor((thursday - toDay(`${year}-01-01`)) / 7) + 1
}

const easter = (y: number): number => {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1
  return Math.round(Date.UTC(y, month - 1, day) / DAY)
}
const saturdayFrom = (iso: ISODate) => { const d = toDay(iso); return d + ((5 - weekday(d) + 7) % 7) }

const cache = new Map<number, Map<number, { fi: string; en: string }>>()
/** Finnish public holidays, plus the two eves that are days off in practice. */
export const holidayOn = (day: number) => {
  const y = Number(fromDay(day).slice(0, 4))
  let m = cache.get(y)
  if (!m) {
    const e = easter(y)
    m = new Map<number, { fi: string; en: string }>([
      [toDay(`${y}-01-01`), { fi: 'Uudenvuodenpäivä', en: 'New Year’s Day' }],
      [toDay(`${y}-01-06`), { fi: 'Loppiainen', en: 'Epiphany' }],
      [e - 2, { fi: 'Pitkäperjantai', en: 'Good Friday' }],
      [e, { fi: 'Pääsiäispäivä', en: 'Easter Sunday' }],
      [e + 1, { fi: '2. pääsiäispäivä', en: 'Easter Monday' }],
      [toDay(`${y}-05-01`), { fi: 'Vappu', en: 'May Day' }],
      [e + 39, { fi: 'Helatorstai', en: 'Ascension Day' }],
      [e + 49, { fi: 'Helluntai', en: 'Whit Sunday' }],
      [saturdayFrom(`${y}-06-20`) - 1, { fi: 'Juhannusaatto', en: 'Midsummer Eve' }],
      [saturdayFrom(`${y}-06-20`), { fi: 'Juhannuspäivä', en: 'Midsummer Day' }],
      [saturdayFrom(`${y}-10-31`), { fi: 'Pyhäinpäivä', en: 'All Saints’ Day' }],
      [toDay(`${y}-12-06`), { fi: 'Itsenäisyyspäivä', en: 'Independence Day' }],
      [toDay(`${y}-12-24`), { fi: 'Jouluaatto', en: 'Christmas Eve' }],
      [toDay(`${y}-12-25`), { fi: 'Joulupäivä', en: 'Christmas Day' }],
      [toDay(`${y}-12-26`), { fi: 'Tapaninpäivä', en: 'St Stephen’s Day' }],
    ])
    cache.set(y, m)
  }
  return m.get(day)
}
