export type Lang = 'fi' | 'en'
export type ISODate = string // YYYY-MM-DD

/** Per weekday + shift: 1 prefers, 0 fine, -1 avoids, -2 cannot. */
export type Pref = 1 | 0 | -1 | -2

export interface Shift {
  id: string
  name: Record<Lang, string>
  letter: Record<Lang, string>
  /** minutes from midnight */
  start: number
  duration: number
  /** unpaid break, minutes; not counted as working time */
  unpaidBreak: number
  /** palette slot 0..5 */
  color: number
  /** fewest people, Monday first; 0 = the shift is not worked that day */
  need: number[]
  /** most people */
  max: number
  /** of those, how many must hold each skill */
  skills: Record<string, number>
}

export type AbsenceType = 'annual' | 'parental' | 'sick' | 'study' | 'other' | 'unavailable' | 'wish'
export interface Absence { id: string; type: AbsenceType; from: ISODate; to: ISODate }

export type RotationMode = 'free' | 'forward' | 'backward' | 'steady' | 'pattern'
export interface Rotation {
  mode: RotationMode
  /** shift id or '' for a day off; one entry per day */
  pattern: string[]
  /** position in the pattern on the period's first day; null lets the planner choose */
  offset: number | null
}

export interface OwnHours { start: number; end: number }

export interface Employee {
  id: string
  name: string
  /** self-employed: working-time limits meant for employees do not bind them */
  self: boolean
  /** hours per week: contract, or for the self-employed what they want; null = not given, gets an even share of the work */
  hours: number | null
  /** upper end when the hours are agreed as a range; null = exactly `hours` */
  hoursMax: number | null
  skills: string[]
  /** [weekday][shiftId]; missing = 0 */
  prefs: Record<string, Pref>[]
  /** [weekday] a standing agreement to work these hours that day, whatever the shifts are; minutes, end may pass midnight */
  own: (OwnHours | null)[]
  rotation: Rotation
  absences: Absence[]
}

export interface Rules {
  minRest: number
  maxConsecDays: number
  maxConsecNights: number
  nightRecovery: number
  weeklyRest: number
  maxWeekHours: number
  extraHours: number
  maxWeekendsInRow: number
  holidays: 'normal' | 'sunday' | 'closed'
}

export type WeightKey = 'hours' | 'fairness' | 'prefs' | 'rotation' | 'rhythm'
export type Weights = Record<WeightKey, number> // 0..3

export type Assignments = Record<string, Record<ISODate, string>>

export interface Balance { hours: number; nights: number; weekends: number }

export interface Project {
  version: 1
  id: string
  name: string
  start: ISODate // always a Monday
  weeks: number
  shifts: Shift[]
  skills: string[]
  /** opening hours of people with their own appointments, instead of work shifts; changes the wording and the starting point */
  open: boolean
  /** newly added people get an even share of the work instead of set hours */
  share: boolean
  /** what newly added people are */
  self: boolean
  employees: Employee[]
  exceptions: { date: ISODate; need: Record<string, number> }[]
  rules: Rules
  weights: Weights
  assignments: Assignments
  /** `${employeeId}|${date}` the planner must leave alone; a locked empty cell is a locked day off */
  locks: string[]
  /** last days of the previous list, so rest and streak rules hold across the boundary */
  history: Assignments
  /** running differences from earlier lists, evened out in this one */
  carry: Record<string, Balance>
  generatedAt: string | null
  sample?: boolean
  /** step of the first-time setup still open, absent once done */
  setup?: number
}

export type IssueKind =
  | 'rest' | 'streak' | 'nights' | 'recovery' | 'weekRest' | 'weekHours' | 'overtime' | 'weekends'
  | 'absence' | 'cannot'
export interface Issue { kind: IssueKind; employeeId: string; date: ISODate; value: number }

export interface Gap { date: ISODate; shiftId: string; missing: number; skill?: string; /** only this part of the shift, minutes of the day */ from?: number; to?: number }
