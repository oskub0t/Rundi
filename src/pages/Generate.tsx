import { useEffect, useRef, useState } from 'react'
import type { Project } from '../engine/types'
import type { Progress, SolveResult } from '../engine/solver'
import type { ToWorker } from '../engine/worker'
import type { T } from '../i18n'
import { update } from '../store'
import { Dialog, Segmented } from '../ui/ui'

const BUDGET = [3000, 15000, 60000]

export function Generate({ p, t, onClose }: { p: Project; t: T; onClose: () => void }) {
  const [effort, setEffort] = useState(0)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [failed, setFailed] = useState(false)
  const worker = useRef<Worker | null>(null)
  const stop = () => { worker.current?.terminate(); worker.current = null }
  useEffect(() => stop, [])

  const start = () => {
    stop(); setFailed(false)
    const w = new Worker(new URL('../engine/worker.ts', import.meta.url), { type: 'module' })
    worker.current = w
    setProgress({ t: 0, filled: 0, needed: 1, cost: 0 })
    w.onerror = () => { stop(); setProgress(null); setFailed(true) }
    w.onmessage = ({ data }: MessageEvent<{ type: 'progress'; progress: Progress } | { type: 'done'; result: SolveResult }>) => {
      if (data.type === 'progress') { setProgress(data.progress); return }
      const { assignments, offsets } = data.result
      update(d => {
        d.assignments = assignments
        d.generatedAt = new Date().toISOString()
        for (const e of d.employees) if (e.id in offsets) e.rotation.offset = offsets[e.id]
      })
      stop(); onClose()
    }
    const msg: ToWorker = { type: 'start', project: p, ms: BUDGET[effort], seed: (Math.random() * 2 ** 31) | 0 }
    w.postMessage(msg)
  }
  const finish = () => worker.current?.postMessage({ type: 'finish' } satisfies ToWorker)

  return (
    <Dialog title={progress ? t.planning : t.genTitle} onClose={() => { stop(); onClose() }}>
      {progress ? (
        <>
          <progress value={progress.t} max={1} aria-label={t.planning} />
          <p className="num">{t.filledOf(progress.filled, progress.needed)}</p>
          <div className="dialog-actions"><button type="button" className="btn" onClick={() => { stop(); setProgress(null) }}>{t.cancel}</button><button type="button" className="btn primary" onClick={finish}>{t.useNow}</button></div>
        </>
      ) : (
        <>
          <p>{t.genBody}</p>
          {failed && <p className="bad" role="alert">{t.genFailed}</p>}
          {p.locks.length > 0 && <p className="row">{t.genLocks(p.locks.length)} <button type="button" className="link" onClick={() => update(d => { d.locks = [] })}>{t.clearLocks}</button></p>}
          <p id="effort"><b>{t.effort}</b></p>
          <Segmented label={t.effort} value={effort} onChange={setEffort} options={t.efforts.map(([a, b], i) => [i, <>{a} <span className="num quiet">{b}</span></>] as const)} />
          <div className="dialog-actions"><button type="button" className="btn" onClick={onClose}>{t.cancel}</button><button type="button" className="btn primary" onClick={start}>{t.start}</button></div>
        </>
      )}
    </Dialog>
  )
}
