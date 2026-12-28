import { useSyncExternalStore } from 'react'
import type { Lang, Project } from './engine/types'
import { newProject, normalize } from './engine/model'

const PREFIX = 'rundi.v1.'
const LIST = PREFIX + 'list.'
export type Theme = 'light' | 'dark'
export interface State {
  project: Project | null
  lists: { id: string; name: string; start: string }[]
  lang: Lang
  theme: Theme | null
  canUndo: boolean; canRedo: boolean
  storageFailed: boolean
}

const read = (k: string) => { try { return localStorage.getItem(PREFIX + k) } catch { return null } }
let failed = false
const write = (k: string, v: string | null) => {
  try { if (v === null) localStorage.removeItem(PREFIX + k); else localStorage.setItem(PREFIX + k, v); failed = false } catch { failed = true }
}
const load = (id: string | null): Project | null => {
  const raw = id && read('list.' + id)
  if (!raw) return null
  try { return normalize(JSON.parse(raw)) } catch { return null }
}
const index = (): State['lists'] => {
  const out: State['lists'] = []
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (!k?.startsWith(LIST)) continue
      const p = load(k.slice(LIST.length))
      if (p) out.push({ id: p.id, name: p.name, start: p.start })
    }
  } catch { /* storage blocked: work in memory */ }
  return out.sort((a, b) => b.start.localeCompare(a.start))
}

const savedLang = read('lang')
let past: Project[] = [], future: Project[] = [], lastTag = '', lastAt = 0
let state: State = {
  project: load(read('current')), lists: index(),
  lang: savedLang === 'fi' || savedLang === 'en' ? savedLang : navigator.language.toLowerCase().startsWith('fi') ? 'fi' : 'en',
  theme: read('theme') as Theme | null, canUndo: false, canRedo: false, storageFailed: false,
}
if (!state.project && state.lists[0]) state.project = load(state.lists[0].id)

const subs = new Set<() => void>()
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch, canUndo: past.length > 0, canRedo: future.length > 0, storageFailed: failed }
  subs.forEach(f => f())
}
const persist = (p: Project | null) => {
  if (p) write('list.' + p.id, JSON.stringify(p))
  write('current', p?.id ?? null)
  const rest = state.lists.filter(x => x.id !== p?.id)
  return p ? [...rest, { id: p.id, name: p.name, start: p.start }].sort((a, b) => b.start.localeCompare(a.start)) : rest
}

export const useStore = (): State => useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => state)
export const getState = () => state

/** Mutate a draft. Rapid edits with the same tag (typing in a field) become one undo step. */
export function update(fn: (draft: Project) => void, tag = '') {
  if (!state.project) return
  const draft = structuredClone(state.project)
  fn(draft)
  const now = Date.now()
  if (!(tag && tag === lastTag && now - lastAt < 1200)) { past.push(state.project); if (past.length > 60) past.shift() }
  lastTag = tag; lastAt = now; future = []
  const lists = persist(draft)
  set({ project: draft, lists })
}
export function undo() { const p = past.pop(); if (!p || !state.project) return; future.push(state.project); lastTag = ''; const lists = persist(p); set({ project: p, lists }) }
export function redo() { const p = future.pop(); if (!p || !state.project) return; past.push(state.project); lastTag = ''; const lists = persist(p); set({ project: p, lists }) }

export function open(p: Project | null) { past = []; future = []; lastTag = ''; const lists = persist(p); set({ project: p, lists }) }
export function openById(id: string) { const p = load(id); if (p) open(p) }
export const create = (name: string) => open(newProject(name))
export function removeCurrent() {
  if (!state.project) return
  write('list.' + state.project.id, null)
  const lists = state.lists.filter(x => x.id !== state.project!.id)
  state = { ...state, lists }
  open(lists[0] ? load(lists[0].id) : null)
}
export function setLang(lang: Lang) { write('lang', lang); set({ lang }) }
export function setTheme(theme: Theme) { write('theme', theme); set({ theme }) }

// Another tab changed something: follow it rather than overwrite it.
addEventListener('storage', e => {
  if (e.key === null || e.key.startsWith(LIST)) {
    const lists = index()
    if (state.project && e.key === LIST + state.project.id) {
      past = []; future = []
      set({ project: load(state.project.id), lists })
    } else set({ lists })
  }
})
