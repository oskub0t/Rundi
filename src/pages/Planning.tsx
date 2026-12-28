import { useEffect, useRef, useState } from 'react'
import type { Project } from '../engine/types'
import type { Progress, SolveResult } from '../engine/solver'
import type { ToWorker } from '../engine/worker'
import type { T } from '../i18n'
import { update } from '../store'
import { Dialog } from '../ui/ui'

/** A few seconds is plenty for a small team; bigger ones get a little longer. */
export const usualTime = (p: Project) => Math.min(10_000, 3000 + p.employees.length * p.weeks * 20)

/** Starts at once: there is nothing to decide first, and undo brings the old schedule back. */
export function Planning({ p, ms, t, onClose }: { p: Project; ms: number; t: T; onClose: () => void }) {
  const [progress, setProgress] = useState<Progress>({ t: 0, filled: 0, needed: 0, cost: 0 })
  const [failed, setFailed] = useState(false), [round, setRound] = useState(0)
  const worker = useRef<Worker | null>(null), close = useRef(onClose)
  close.current = onClose

  useEffect(() => {
    const w = new Worker(new URL('../engine/worker.ts', import.meta.url), { type: 'module' })
    worker.current = w
    w.onerror = () => { w.terminate(); setFailed(true) }
    w.onmessage = ({ data }: MessageEvent<{ type: 'progress'; progress: Progress } | { type: 'done'; result: SolveResult }>) => {
      if (data.type === 'progress') { setProgress(data.progress); return }
      const { assignments, offsets } = data.result
      update(d => {
        d.assignments = assignments
        d.generatedAt = new Date().toISOString()
        for (const e of d.employees) if (e.id in offsets) e.rotation.offset = offsets[e.id]
      })
      w.terminate(); close.current()
    }
    w.postMessage({ type: 'start', project: p, ms, seed: (Math.random() * 2 ** 31) | 0 } satisfies ToWorker)
    return () => w.terminate()
  }, [round])

  return (
    <Dialog title={t.planning} onClose={onClose}>
      {failed ? (
        <><p className="bad" role="alert">{t.genFailed}</p><div className="dialog-actions"><button type="button" className="btn primary" onClick={() => { setFailed(false); setRound(round + 1) }}>{t.generate}</button></div></>
      ) : (
        <>
          <progress value={progress.t} max={1} aria-label={t.planning} />
          <p className="num quiet">{progress.needed > 0 ? t.filledOf(progress.filled, progress.needed) : '\u00a0'}</p>
          <div className="dialog-actions"><button type="button" className="btn" onClick={onClose}>{t.cancel}</button></div>
        </>
      )}
    </Dialog>
  )
}
