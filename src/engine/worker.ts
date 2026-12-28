import type { Project } from './types'
import { createSolver } from './solver'

export type ToWorker = { type: 'start'; project: Project; ms: number; seed: number } | { type: 'finish' }

let finish = false
onmessage = ({ data }: MessageEvent<ToWorker>) => {
  if (data.type === 'finish') { finish = true; return }
  finish = false
  const run = createSolver(data.project, data.ms, data.seed)
  const tick = () => {
    const progress = run.step(120)
    postMessage({ type: 'progress', progress })
    if (finish || progress.t >= 1) postMessage({ type: 'done', result: run.result() })
    else setTimeout(tick, 0)
  }
  tick()
}
