import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from './OrcaButton'
import { Modal } from './Controls'
import { Check } from 'lucide-react'
import { advance, loadDemo, ordered, storageKey, voices, type Project, type Line, type Sample } from './demo'
import { usePlayer } from './Player'
import Library from './Library'
import Settings from './Settings'
import { Editor, ExportDialog, ResetDialog } from './Dialogs'

type View = 'studio' | 'library' | 'settings'
type Panel = 'new' | 'edit' | 'export' | 'reset' | 'help' | null
type Update = (p: Project) => Project
function bindSamples(p: Project, pool: Sample[]) {
  const rates = pool.map((c) => c.speed / 5)
  return {
    ...p,
    lines: p.lines.map((l, j) => {
      const candidates = ordered(l, pool)
      const key = p.lib === '知识讲解' ? candidates[0] : candidates[j % Math.max(1, candidates.length)]
      return { ...l, rates, takes: [key ?? l.takes[0]] }
    }),
  }
}
export function useStudio() {
  const [data, setData] = useState(loadDemo)
  const [selectedLibrary, selectLibrary] = useState(data.libraries[0])
  const [section, setSection] = useState<'reading' | 'voice'>('reading')
  const [view, setView] = useState<View>(() => {
    const page = new URLSearchParams(location.search).get('view')
    return page === 'library' || page === 'settings' ? page : 'studio'
  })
  const [catalog, setCatalog] = useState<Record<string, Sample[]>>({})
  const [modal, setModal] = useState<Panel>(null)
  const [drawer, setDrawer] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [message, setMessage] = useState('')
  const [saved, setSaved] = useState(true)
  const [staged, setStaged] = useState(false)
  const hide = useRef(0)
  const p = data.projects.find((p) => p.id === data.current)!
  const pool = catalog[p.lib] ?? []
  const notify = useCallback((text: string) => {
    clearTimeout(hide.current)
    setMessage(text)
    hide.current = window.setTimeout(() => setMessage(''), 3000)
  }, [])
  function update(ch: Update) {
    setData((d) => ({ ...d, projects: d.projects.map((row) => (row.id === p.id ? ch(row) : row)) }))
  }
  const a = usePlayer(p, (index) => update((row) => ({ ...row, index })))
  const taskActive = data.projects.some((row) => row.running || row.lines.some((l) => l.redo))
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(data))
      setSaved(true)
    } catch {
      setSaved(false)
    }
  }, [data])
  useEffect(() => {
    if (!taskActive) return
    const timer = window.setInterval(() => {
      const now = Date.now()
      setData((d) => {
        const projects = d.projects.map((row) => advance(row, now))
        return projects.some((x, i) => x !== d.projects[i]) ? { ...d, projects } : d
      })
    }, 140)
    return () => clearInterval(timer)
  }, [taskActive])
  const onCatalog = useCallback(
    (name: string, samples: Sample[]) => setCatalog((c) => ({ ...c, [name]: samples })),
    [],
  )
  function go(next: View | 'speech', id?: string, line?: number) {
    a.stop(next === 'studio' && !!id)
    setDrawer(false)
    setModal(null)
    setStaged(false)
    setSection(next === 'speech' ? 'voice' : 'reading')
    setView(next === 'speech' ? 'settings' : next)
    if (id)
      setData((d) => ({
        ...d,
        current: id,
        projects:
          line === undefined
            ? d.projects
            : d.projects.map((row) => (row.id === id ? { ...row, index: line } : row)),
      }))
  }
  function show(panel: Panel) {
    a.stop()
    setModal(panel)
    setDrawer(false)
  }
  function commit(next: Project) {
    const list = catalog[next.lib] ?? []
    if (next.running && !list.some((v) => v.status !== '已排除')) {
      notify('这个语气库缺少可用样本，请先更换。')
      return
    }
    a.stop(true)
    const project = !next.generated ? bindSamples(next, list) : next
    setData((d) => ({
      ...d,
      current: project.id,
      projects: [project, ...d.projects.filter((r) => r.id !== project.id)],
    }))
    setModal(null)
    setView('studio')
    notify(
      project.running
        ? '已开始模拟生成'
        : project.generated
          ? '修改已保存'
          : '草稿已保存，点击「开始生成」继续',
    )
  }
  function task() {
    if (!p.running && !pool.some((s) => s.status !== '已排除')) return notify('暂无可用样本，请更换语气库。')
    update((proj) => ({
      ...(!proj.generated && !proj.running ? bindSamples(proj, pool) : proj),
      running: !proj.running,
      nextDue: Date.now() + 980,
    }))
    notify(p.running ? '已暂停生成，已完成的句子仍可播放' : '已开始模拟生成')
  }
  function changeLine(ch: (l: Line) => Line) {
    update((row) => ({ ...row, lines: row.lines.map((v, i) => (i === p.index ? ch(v) : v)) }))
  }
  function redo(key: number) {
    if (a.playingId) a.stop()
    const due = Date.now() + 1250
    changeLine((l) => ({ ...l, redo: { clip: key, due } }))
    notify('正在重做第 ' + (p.index + 1) + ' 句，仅替换本句')
  }
  function undo() {
    const pending = !!p.lines[p.index].redo
    a.stop(true)
    changeLine((l) => (pending ? { ...l, redo: undefined } : { ...l, takes: l.takes.slice(0, -1) }))
    notify(pending ? '已取消重做' : '已恢复上一版和对应的语气参考')
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && drawer) {
        setDrawer(false)
        return
      }
      if (
        view !== 'studio' ||
        modal ||
        drawer ||
        document.querySelector('[role="dialog"],[role="menu"]') ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        e.repeat
      )
        return
      if (
        (e.target as HTMLElement).closest(
          'input,textarea,button,select,[contenteditable=true],[role="slider"]',
        )
      )
        return
      if (e.code === 'Space' && (p.running || p.generated)) {
        e.preventDefault()
        a.toggle()
      }
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault()
        a.jump(Math.max(0, Math.min(p.lines.length - 1, p.index + (e.key === 'ArrowUp' ? -1 : 1))))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  const editor = modal === 'new' || modal === 'edit'
  const close = () => setModal(null)

  function backToStudio() {
    a.stop()
    setStaged(false)
    setView('studio')
    setDrawer(false)
  }
  const utilityPages = (
    <>
      <div hidden={view !== 'library'} className="lib-root">
        <Library
          libraries={data.libraries}
          selected={selectedLibrary}
          setSelected={selectLibrary}
          onCatalog={onCatalog}
          onAdd={(names) => setData((d) => ({ ...d, libraries: [...new Set([...d.libraries, ...names])] }))}
          onPreview={a.onPreview}
          playingId={a.playingId}
          notify={notify}
        />
      </div>
      <div hidden={view !== 'settings'} className="settings-root">
        <Settings
          section={view === 'settings' ? section : undefined}
          settings={data.settings}
          voices={voices}
          onPreview={a.onPreview}
          playingId={a.playingId}
          notify={notify}
          onSave={(settings) => {
            setData((d) => ({ ...d, settings }))
            notify('演示设置已保存，默认音色仅用于新项目')
            if (staged) {
              a.stop()
              setView('studio')
              setStaged(false)
            }
          }}
        />
      </div>
    </>
  )
  const dialogs = (
    <>
      {editor && (
        <Editor
          d={data}
          hidden={staged}
          close={close}
          existing={modal === 'edit' ? p : undefined}
          submit={commit}
          config={() => {
            setSection('reading')
            setStaged(true)
            setView('settings')
          }}
        />
      )}
      {modal === 'export' && <ExportDialog p={p} notify={notify} close={close} />}
      {modal === 'reset' && <ResetDialog close={close} />}
      {modal === 'help' && (
        <Modal title="试用配音工作台" close={close} actions={<Button onClick={close}>开始体验</Button>}>
          <p>
            <b>1　先听第三句。</b> 点「播放本句」，再试听右侧的推荐样本。切换试听时，正文暂停。
          </p>
          <p>
            <b>2　试着换个语气。</b> 点「使用」模拟重做，点「听前后句」比较衔接。点「撤销」可恢复原样。
          </p>
          <p>
            <b>3　新建项目。</b>{' '}
            填入示例稿或测试文本，选好音色和语气库后，点「开始生成」。播放追上进度时会等待下一句。
          </p>
          <p>
            <b>4　管理参考和模型。</b> 侧栏可切换语气库、试听和验收录音。左下角打开模型设置，工作台上方的
            IndexTTS 直接进入语音生成设置。
          </p>
          <p>
            <b>键盘</b>　Ctrl + K 搜索项目或句子，空格播放或暂停，↑ ↓
            切换句子。键盘焦点在按钮上时空格操作该按钮。
          </p>
          <div className="sp-hint">
            {a.canSpeak
              ? '使用本机中文朗读模拟试听，声音与时间仅供体验。'
              : '未检测到本机中文声音，当前使用无声进度演示。可在装有中文语音的浏览器中打开。'}
            这是纯前端演示，不连接模型。项目保存在当前浏览器，关闭页面后模拟任务暂停。请只使用测试内容。
          </div>
        </Modal>
      )}
      {message && (
        <div className="notice" role="status">
          <Check size={17} />
          {message}
        </div>
      )}
    </>
  )
  return {
    data,
    view,
    p,
    a,
    pool,
    catalog,
    drawer,
    setDrawer,
    collapsed,
    setCollapsed,
    staged,
    saved,
    modal,
    go,
    show,
    task,
    redo,
    undo,
    backToStudio,
    selectedLibrary,
    selectLibrary,
    utilityPages,
    dialogs,
  }
}
export type StudioState = ReturnType<typeof useStudio>
