import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { Shift } from '../engine/types'

const PATHS = {
  undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3', redo: 'm15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3', plus: 'M12 5v14M5 12h14', close: 'M6 6l12 12M18 6 6 18',
  left: 'm14.5 6-6 6 6 6', right: 'm9.5 6 6 6-6 6', down: 'm6 9.5 6 6 6-6', check: 'm5 12.5 4.5 4.5L19 7.5',
  clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16M12 8v4.5l3 1.8', minus: 'M6 12h12', print: 'M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z', sheet: 'M5 4h14v16H5zM5 9.5h14M5 14.5h14M10.5 9.5V20',
  theme: 'M12 4a8 8 0 1 0 0 16zM12 4a8 8 0 0 1 0 16', trash: 'M5 7h14M10 7V4.5h4V7M7 7l.8 13h8.4L17 7', alert: 'M12 4 2.8 20h18.4zM12 10v4.5M12 17.2v.3',
  menu: 'M4 7h16M4 12h16M4 17h16', roster: 'M4 5h16v15H4zM4 10h16M9.3 10v10M14.6 10v10', team: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.4-4 2.8-6 6.5-6s6.1 2 6.5 6M16 4.5a3.3 3.3 0 0 1 0 6.3M18 14.5c2 .8 3.2 2.6 3.5 5.5',
  shifts: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2', settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5', analytics: 'M4 20h16M7 20v-7M12 20V5M17 20v-10',
  next: 'M5 5v14M9.5 12H20M15.5 7.5 20 12l-4.5 4.5', copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
}
export type IconName = keyof typeof PATHS
export const Icon = ({ name }: { name: IconName }) => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={PATHS[name]} /></svg>
)

/** Number field that accepts a comma or a point and only commits real numbers. */
export function NumberField({ value, onChange, min = 0, max = 999, step = 1, label, unit, id, integer, hideLabel, describedBy }: {
  value: number; onChange: (n: number) => void; min?: number; max?: number; step?: number; label: string; unit?: string; id?: string; integer?: boolean; hideLabel?: boolean; describedBy?: string
}) {
  const auto = useId(), key = id ?? auto
  const [text, setText] = useState<string | null>(null)
  const shown = text ?? String(value)
  const commit = (raw: string) => {
    const n = parseFloat(raw.replace(',', '.'))
    if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, integer ? Math.round(n) : n)))
  }
  const nudge = (d: number) => { setText(null); onChange(Math.min(max, Math.max(min, Math.round((value + d) * 100) / 100))) }
  return (
    <div className="field">
      <label htmlFor={key} className={hideLabel ? 'visually-hidden' : undefined}>{label}</label>
      <div className="number">
        <button type="button" tabIndex={-1} aria-label={`${label} −${step}`} onClick={() => nudge(-step)} disabled={value <= min}><Icon name="minus" /></button>
        <input id={key} name={key} inputMode={integer ? 'numeric' : 'decimal'} autoComplete="off" value={shown} aria-describedby={describedBy}
          onChange={e => { setText(e.target.value); commit(e.target.value) }} onBlur={() => setText(null)} onFocus={e => e.target.select()}
          onKeyDown={e => { if (e.key === 'ArrowUp') { e.preventDefault(); nudge(step) } if (e.key === 'ArrowDown') { e.preventDefault(); nudge(-step) } }} />
        {unit && <span className="unit" aria-hidden="true">{unit}</span>}
        <button type="button" tabIndex={-1} aria-label={`${label} +${step}`} onClick={() => nudge(step)} disabled={value >= max}><Icon name="plus" /></button>
      </div>
    </div>
  )
}

/** Folded-away options: closed until asked for. */
export const More = ({ title, children }: { title: string; children: ReactNode }) => (
  <details className="more"><summary>{title}<Icon name="down" /></summary><div className="column">{children}</div></details>
)

export function Segmented<V extends string | number>({ value, options, onChange, label }: { value: V; options: readonly (readonly [V, ReactNode])[]; onChange: (v: V) => void; label: string }) {
  const name = useId()
  return (
    <fieldset className="segmented">
      <legend className="visually-hidden">{label}</legend>
      {options.map(([v, text]) => (
        <label key={v}><input type="radio" name={name} checked={v === value} onChange={() => onChange(v)} /><span>{text}</span></label>
      ))}
    </fieldset>
  )
}

export function Dialog({ title, onClose, children, className = '', anchor }: { title: string; onClose: () => void; children: ReactNode; className?: string; anchor?: DOMRect }) {
  const ref = useRef<HTMLDialogElement>(null)
  const head = useId()
  const [style, setStyle] = useState<CSSProperties>()
  useEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
    if (anchor) {
      const w = d.offsetWidth, h = d.offsetHeight
      const top = anchor.bottom + 6 + h < innerHeight ? anchor.bottom + 6 : Math.max(8, anchor.top - h - 6)
      setStyle({ top, left: Math.max(8, Math.min(innerWidth - w - 8, anchor.left + anchor.width / 2 - w / 2)) })
    }
  }, [anchor])
  return (
    <dialog ref={ref} aria-labelledby={head} className={`${className} ${anchor ? 'anchored' : ''}`} style={style}
      onCancel={e => { e.preventDefault(); onClose() }} onClick={e => { if (e.target === ref.current) onClose() }}>
      <div className="dialog-body">
        <div className="dialog-head"><h2 id={head}>{title}</h2><CloseButton onClose={onClose} /></div>
        {children}
      </div>
    </dialog>
  )
}
let closeLabel = ''
export const setCloseLabel = (s: string) => { closeLabel = s }
const CloseButton = ({ onClose }: { onClose: () => void }) => <button type="button" className="ghost square" aria-label={closeLabel} onClick={onClose}><Icon name="close" /></button>

/** The Rundi mark: a 24-hour dial drawn from the shifts themselves, midnight at the top. */
export function Dial({ shifts, size = 28, labels }: { shifts: Shift[]; size?: number; labels?: (s: Shift) => string }) {
  const sorted = [...shifts].sort((a, b) => a.start - b.start)
  const lanes: number[] = [], lane = new Map<string, number>()
  if (labels) for (const s of sorted) {
    let l = lanes.findIndex(end => end <= s.start)
    if (l < 0) l = lanes.length
    lanes[l] = s.start + s.duration; lane.set(s.id, l)
  }
  // the last shift wraps past midnight into the first one's lane
  const thick = labels ? 9 : 17, gap = labels ? 1.2 : 0
  const pt = (m: number, r: number) => { const a = (m / 1440) * 2 * Math.PI - Math.PI / 2; return [50 + r * Math.cos(a), 50 + r * Math.sin(a)] }
  return (
    <svg className="dial" viewBox="0 0 100 100" width={size} height={size} role={labels ? 'img' : undefined} aria-hidden={labels ? undefined : true} aria-label={labels ? sorted.map(labels).join(', ') : undefined}>
      {labels && [0, 6, 12, 18].map(h => { const [x, y] = pt(h * 60, 17); return <text key={h} x={x} y={y} className="dial-hour">{h}</text> })}
      <circle cx="50" cy="50" r={labels ? 43 : 40} className="dial-track" strokeWidth={labels ? thick : thick} />
      {sorted.map(s => {
        const r = (labels ? 43 : 40) - (lane.get(s.id) ?? 0) * (thick + gap), pad = labels ? 6 : 16
        const a = s.start + pad, b = s.start + Math.min(s.duration, 1439) - pad
        const [x1, y1] = pt(a, r), [x2, y2] = pt(b, r)
        return <path key={s.id} d={`M${x1} ${y1}A${r} ${r} 0 ${b - a > 720 ? 1 : 0} 1 ${x2} ${y2}`} strokeWidth={thick} className={`stroke-${s.color}`} />
      })}
    </svg>
  )
}

/** One floating tooltip for everything carrying data-tip; works with hover, focus and tap. */
export function Tooltip() {
  const [tip, setTip] = useState<{ text: string; x: number; y: number; below: boolean } | null>(null)
  useEffect(() => {
    const show = (e: Event) => {
      const el = (e.target as Element | null)?.closest?.('[data-tip]')
      if (!el) { setTip(null); return }
      const r = el.getBoundingClientRect(), below = r.top < 90
      setTip({ text: el.getAttribute('data-tip')!, x: Math.max(90, Math.min(innerWidth - 90, r.left + r.width / 2)), y: below ? r.bottom + 8 : r.top - 8, below })
    }
    const hide = () => setTip(null)
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') hide() }
    document.addEventListener('pointerover', show); document.addEventListener('focusin', show)
    document.addEventListener('focusout', hide); document.addEventListener('scroll', hide, true); document.addEventListener('keydown', esc)
    document.addEventListener('pointerdown', show)
    return () => {
      document.removeEventListener('pointerover', show); document.removeEventListener('focusin', show)
      document.removeEventListener('focusout', hide); document.removeEventListener('scroll', hide, true); document.removeEventListener('keydown', esc)
      document.removeEventListener('pointerdown', show)
    }
  }, [])
  return tip && <div className={`tooltip ${tip.below ? 'below' : ''}`} role="tooltip" style={{ left: tip.x, top: tip.y }}>{tip.text}</div>
}
