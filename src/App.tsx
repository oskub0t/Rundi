import { useEffect, useMemo, useRef, useState } from 'react'
import { analyse } from './engine/analytics'
import { defaultShifts, draftProject, nextPeriod, sampleProject } from './engine/model'
import { words, fmtRange, type T } from './i18n'
import { addDays } from './engine/dates'
import type { Lang, Project } from './engine/types'
import { getState, open, openById, removeCurrent, setLang, setTheme, update, useStore, type Theme } from './store'
import { Dial, Dialog, Icon, Segmented, setCloseLabel, Tooltip } from './ui/ui'
import { Tour, tourPage } from './Tour'
import { Setup } from './pages/Setup'
import { Roster } from './pages/Roster'
import { People } from './pages/People'
import { Settings } from './pages/Settings'
import { Analytics } from './pages/Analytics'
import type { Imported } from './excel'

const PAGES = ['roster', 'team', 'settings', 'analytics'] as const
type Page = (typeof PAGES)[number]
const hash = (): Page => { const h = location.hash.slice(1); return PAGES.find(x => x === h) ?? 'roster' }

export function App() {
  const s = useStore(), { project: p, lang } = s, t = words(lang, p?.open)
  setCloseLabel(t.close)
  const [page, setPage] = useState<Page>(hash)
  const [menu, setMenu] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [imported, setImported] = useState<Imported | 'bad' | 'unreadable' | null>(null)
  const [toast, setToast] = useState('')
  const [tour, setTour] = useState<number | null>(null)
  const [autoPlan, setAutoPlan] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const a = useMemo(() => (p ? analyse(p) : null), [p])

  useEffect(() => {
    const f = () => { setPage(hash()); scrollTo(0, 0) }
    addEventListener('hashchange', f); return () => removeEventListener('hashchange', f)
  }, [])
  useEffect(() => { document.documentElement.lang = lang; document.title = p ? `${p.name} | Rundi` : 'Rundi' }, [lang, p?.name])
  useEffect(() => { if (s.theme) document.documentElement.dataset.mode = s.theme }, [s.theme])
  useEffect(() => { if (!toast) return; const h = setTimeout(() => setToast(''), 4000); return () => clearTimeout(h) }, [toast])

  const go = (x: Page) => { location.hash = x }
  const pickFile = () => file.current?.click()
  const onFile = async (f?: File) => {
    if (!f) return
    const { readWorkbook, ImportError } = await import('./excel')
    try { setImported(await readWorkbook(await f.arrayBuffer())) } catch (e) { setImported(e instanceof ImportError ? e.reason : 'unreadable') }
  }
  const doExport = async (full: boolean) => { const { download } = await import('./excel'); await download(getState().project!, lang, full); setExporting(false); setToast(t.saved) }
  // a schedule nobody has filled in yet belongs in the setup steps, not on an empty page
  const step = !p ? null : p.setup ?? (!p.employees.length && !p.generatedAt ? 0 : null)
  const begin = () => { setTour(null); open(draftProject(t.myList)); go('roster') }
  const demo = () => { open(sampleProject(lang)); go('roster'); setTour(0) }
  const toStep = (n: number) => { go(tourPage(n)); setTour(n) }

  const langs = (
    <div className="langs" role="group" aria-label={t.language}>{(['fi', 'en'] as Lang[]).map(l => <button key={l} type="button" lang={l} aria-pressed={lang === l} aria-label={l === 'fi' ? 'Suomi' : 'English'} onClick={() => setLang(l)}>{l.toUpperCase()}</button>)}</div>
  )

  return (
    <>
      <input ref={file} type="file" hidden accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={e => { void onFile(e.target.files?.[0]); e.target.value = '' }} />
      <header className="topbar">
        <a className="brand" href="#roster"><Dial shifts={p?.shifts.length ? p.shifts : defaultShifts()} /><span>Rundi</span></a>
        {p && step === null && <nav className="tabs" aria-label="Rundi">{PAGES.map(x => <a key={x} href={`#${x}`} aria-current={page === x ? 'page' : undefined}><Icon name={x} /><span>{t.nav[x]}</span></a>)}</nav>}
        <div className="topbar-end">
          {langs}
          {p && step === null && <button type="button" className="ghost list-name" aria-label={`${t.menu}: ${p.name}`} onClick={() => setMenu(true)}><span>{p.name}</span><Icon name="menu" /></button>}
        </div>
      </header>
      {s.storageFailed && <p className="banner bad" role="alert"><Icon name="alert" />{t.storageFull}</p>}

      {p?.sample && tour === null && <p className="banner"><span>{t.sampleBar}</span><button type="button" className="link" onClick={begin}>{t.getStarted}</button></p>}

      {!p || !a ? <Welcome t={t} lang={lang} onImport={pickFile} onBegin={begin} onDemo={demo} />
        : step !== null ? <Setup key={p.id} p={p} step={step} t={t} lang={lang} onDone={() => { update(d => { delete d.setup }); setAutoPlan(true); go('roster') }} />
        : page === 'team' ? <People key={p.id} p={p} t={t} lang={lang} />
        : page === 'settings' ? <Settings p={p} t={t} lang={lang} />
        : page === 'analytics' ? <Analytics p={p} a={a} t={t} lang={lang} />
        : <Roster key={p.id} p={p} a={a} t={t} lang={lang} onExport={() => setExporting(true)} canUndo={s.canUndo} canRedo={s.canRedo} autoPlan={autoPlan}
            onPlanned={() => { setAutoPlan(false); if (tour === 0 && getState().project?.generatedAt) toStep(1) }} />}

      {p && <footer className="foot"><p>{t.privacy}</p></footer>}
      {tour !== null && p?.sample && step === null && <Tour step={tour} t={t} onStep={toStep} onEnd={() => setTour(null)} onOwn={begin} />}

      {menu && p && <Lists p={p} t={t} lang={lang} lists={s.lists} onClose={() => setMenu(false)} onImport={() => { setMenu(false); pickFile() }} onExport={() => { setMenu(false); setExporting(true) }} go={go} onBegin={begin} onDemo={demo} theme={s.theme} />}
      {exporting && (
        <Dialog title={t.exportTitle} onClose={() => setExporting(false)}>
          <div className="choices">
            <button type="button" className="choice tall" onClick={() => void doExport(false)}><Icon name="team" /><span><b>{t.exportTeam}</b><span className="note">{t.exportTeamHint}</span></span></button>
            <button type="button" className="choice tall" onClick={() => void doExport(true)}><Icon name="sheet" /><span><b>{t.exportFull}</b><span className="note">{t.exportFullHint}</span></span></button>
          </div>
        </Dialog>
      )}
      {imported && (
        <Dialog title={typeof imported === 'string' ? t.import : t.impTitle} onClose={() => setImported(null)}>
          {typeof imported === 'string' ? <><p role="alert">{imported === 'bad' ? t.impBad : t.impUnreadable}</p><div className="dialog-actions"><button type="button" className="btn primary" onClick={() => { setImported(null); pickFile() }}>{t.importFile}</button></div></> : (
            <>
              <p><b>{imported.project.name}</b><br /><span className="num">{fmtRange(lang, imported.project.start, addDays(imported.project.start, imported.project.weeks * 7 - 1))}, {t.impSummary(imported.project.employees.length, imported.project.weeks)}</span></p>
              {imported.edits > 0 && <p>{t.impEdits(imported.edits)}</p>}
              <p className="quiet small">{t.impOnly}</p>
              {imported.unknown.length > 0 && <p className="bad">{t.impSkipped(imported.unknown.join(', '))}</p>}
              <p className="quiet">{t.impNext}: {t.nextPeriodHint}</p>
              <div className="dialog-actions">
                <button type="button" className="btn" onClick={() => { open(nextPeriod(imported.project)); setImported(null); go('roster') }}>{t.impNext}</button>
                <button type="button" className="btn primary" onClick={() => { open(imported.project); setImported(null); go('roster') }}>{t.impAsIs}</button>
              </div>
            </>
          )}
        </Dialog>
      )}
      <div className="toast" role="status">{toast && <p>{toast}</p>}</div>
      <Tooltip />
    </>
  )
}

function Welcome({ t, lang, onImport, onBegin, onDemo }: { t: T; lang: Lang; onImport: () => void; onBegin: () => void; onDemo: () => void }) {
  return (
    <main className="page welcome">
      <div>
        <h1>{t.hello}</h1>
        <p className="lead">{t.helloBody}</p>
        <div className="row">
          <button type="button" className="btn primary" onClick={onBegin}>{t.getStarted}</button>
          <button type="button" className="btn" onClick={onDemo}>{t.seeDemo}</button>
        </div>
        <button type="button" className="link" onClick={onImport}>{t.haveFile}</button>
        <p className="quiet small">{t.privacy}</p>
      </div>
      <Dial shifts={defaultShifts()} size={420} labels={s => s.name[lang]} />
    </main>
  )
}

function Lists({ p, t, lang, lists, onClose, onImport, onExport, go, onBegin, onDemo, theme }: { onBegin: () => void; onDemo: () => void; theme: Theme | null; p: Project; t: T; lang: Lang; lists: { id: string; name: string; start: string }[]; onClose: () => void; onImport: () => void; onExport: () => void; go: (x: Page) => void }) {
  const [asking, setAsking] = useState(false)
  return (
    <Dialog title={t.menu} onClose={onClose} className="lists">
      <div className="field"><label htmlFor="list-name">{t.rename}</label><input id="list-name" name="list-name" autoComplete="off" maxLength={80} value={p.name} onChange={e => update(d => { d.name = e.target.value }, 'list')} /></div>
      {lists.length > 1 && <div className="choices">{lists.map(x => <button key={x.id} type="button" className="choice" aria-pressed={x.id === p.id} onClick={() => { if (x.id !== p.id) openById(x.id); onClose() }}><span>{x.name} <span className="num quiet">{fmtRange(lang, x.start, x.start)}</span></span>{x.id === p.id && <Icon name="check" />}</button>)}</div>}
      <div className="choices">
        <button type="button" className="choice tall" onClick={() => { open(nextPeriod(p)); onClose(); go('roster') }}><Icon name="next" /><span><b>{t.nextPeriod}</b><span className="note">{t.nextPeriodHint}</span></span></button>
        <button type="button" className="choice" onClick={() => { onClose(); onBegin() }}><Icon name="plus" /><span>{t.newList}</span></button>
        <button type="button" className="choice" onClick={onImport}><Icon name="sheet" /><span>{t.import}</span></button>
        <button type="button" className="choice" onClick={onExport}><Icon name="sheet" /><span>{t.export}</span></button>
        <button type="button" className="choice" onClick={() => { onClose(); onDemo() }}><Icon name="next" /><span>{t.seeDemo}</span></button>
      </div>
      <div className="ask"><p><b>{t.appearance}</b></p><Segmented label={t.appearance} value={theme ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')} options={[['light', t.light], ['dark', t.dark]] as const} onChange={setTheme} /></div>
      <p className="quiet small">{t.backup}</p>
      {asking ? <div className="confirm"><p>{t.deleteAsk(p.name)}</p><div className="dialog-actions"><button type="button" className="btn" onClick={() => setAsking(false)}>{t.cancel}</button><button type="button" className="btn danger" onClick={() => { removeCurrent(); onClose() }}>{t.deleteList}</button></div></div>
        : <button type="button" className="btn danger" onClick={() => setAsking(true)}><Icon name="trash" />{t.deleteList}</button>}
    </Dialog>
  )
}
