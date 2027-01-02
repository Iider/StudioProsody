import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Dialog, Tooltip } from 'radix-ui'
import {
  AudioLines,
  AudioWaveform,
  CheckCheck,
  CircleHelp,
  CornerDownLeft,
  Download,
  FileAudio2,
  FolderClosed,
  Headphones,
  LibraryBig,
  Menu,
  Moon,
  PanelLeft,
  PanelRight,
  Plus,
  RotateCcw,
  Search,
  Settings2,
  SquarePen,
  Sun,
  X,
  ChevronDown,
  ChevronRight,
  ArrowLeft,
  SlidersHorizontal,
} from 'lucide-react'
import { duration, fmt, storageKey, type Project } from './demo'
import { useStudio, type StudioState } from './useStudio'
import { Button } from './OrcaButton'
import OrcaDesk from './OrcaDesk'

type Session = { s: StudioState }

function Tool({
  title,
  children,
  onClick,
  active = false,
  className = '',
}: {
  title: string
  children: ReactNode
  onClick: () => void
  active?: boolean
  className?: string
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={title}
          className={'oc-tool ' + className + (active ? ' is-active' : '')}
          onClick={onClick}
        >
          {children}
        </Button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content sideOffset={6} className="oc-tip">
          {title}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

const colors = [
  ['#8adeff', '#467edc', '#102563'],
  ['#ffd99a', '#f48676', '#5c3568'],
  ['#ddbaff', '#9379db', '#302452'],
]
// Three small illustrated covers distinguish projects without loading external images.
function Cover({ id }: { id: string }) {
  const index = Number(id.at(-1)) % 3 || 0,
    [light, mid, dark] = colors[index]
  const rid = 'cover-' + id
  return (
    <svg width="34" height="34" viewBox="0 0 40 40" className="oc-cover" aria-hidden>
      <defs>
        <linearGradient x1="0" y1="0" x2=".45" y2="1" id={rid}>
          <stop stopColor={light} />
          <stop offset="1" stopColor={mid} />
        </linearGradient>
      </defs>
      <rect width="40" height="40" fill={'url(#' + rid + ')'} />
      <circle
        cx={index === 0 ? 27 : 14}
        cy={index === 2 ? 15 : 12}
        r={index === 2 ? 9 : 6}
        fill="#fff"
        opacity=".78"
      />
      {index === 1 ? (
        <path
          d="M0 28 V17 H5 V23 H11 V20 H15 V24 H19 V10 H23 V20 H26 V14 H31 V21 H36 V16 H40 V40 H0Z"
          fill={dark}
          opacity=".65"
        />
      ) : (
        <path
          d={index === 0 ? 'M0 20 7 13 17 22 27 16 40 26V40H0Z' : 'M0 26 Q9 16 19 22T40 16V40H0Z'}
          fill={mid}
        />
      )}
      <path d="M0 30Q9 30 18 25 T40 21V40H0Z" fill={dark} opacity=".63" />
      <path d="M0 28Q8 24 22 31 T40 30V40H0Z" fill={dark} />
      <path d="M0 36Q18 31 40 38" stroke={light} opacity=".5" fill="none" />
    </svg>
  )
}

function ProjectRow({ s, row }: { s: StudioState; row: Project }) {
  const sec = row.lines.reduce((a, l) => a + duration(l), 0)
  return (
    <button
      className="oc-project"
      aria-label={row.name}
      aria-current={s.view === 'studio' && row.id === s.p.id ? 'page' : undefined}
      onClick={() => s.go('studio', row.id)}
    >
      <Cover id={row.id} />
      <span>
        <strong>{row.name}</strong>
        <small>
          {row.running
            ? '生成中'
            : !row.generated
              ? '草稿'
              : row.generated < row.lines.length
                ? '已暂停'
                : fmt(sec)}
          <i>·</i>
          {row.lines.length} 句
        </small>
      </span>
      {row.running ? (
        <span className="oc-working" />
      ) : row.id === s.p.id && s.view === 'studio' ? (
        <AudioLines size={15} />
      ) : null}
    </button>
  )
}

function Sidebar({ s, search }: { s: StudioState; search: () => void }) {
  const [projects, expand] = useState(true)
  const [libraries, showLib] = useState(true)
  return (
    <aside className="oc-side" aria-label="资源侧栏">
      <div className="oc-brand">
        <strong>StudioProsody</strong>
        <Tool
          title="收起侧栏"
          onClick={() => {
            if (s.drawer) s.setDrawer(false)
            else s.setCollapsed(true)
          }}
        >
          <PanelLeft />
        </Tool>
      </div>
      <button className="oc-find" onClick={search}>
        <Search size={15} />
        搜索项目或句子<kbd>Ctrl K</kbd>
      </button>
      <div className="oc-tree">
        <div className="oc-group">
          <button onClick={() => expand(!projects)} aria-expanded={projects}>
            {projects ? <ChevronDown /> : <ChevronRight />}配音项目
          </button>
          <Tool title="新建项目" onClick={() => s.show('new')}>
            <Plus />
          </Tool>
        </div>
        {projects && s.data.projects.map((row) => <ProjectRow key={row.id} s={s} row={row} />)}
        <div className="oc-group oc-group2">
          <button
            onClick={() => showLib(!libraries)}
            aria-expanded={libraries}
            aria-label={libraries ? '收起语气库列表' : '展开语气库列表'}
          >
            {libraries ? <ChevronDown /> : <ChevronRight />}语气库
          </button>
          <Tool title="管理语气库" onClick={() => s.go('library')}>
            <SlidersHorizontal />
          </Tool>
        </div>
        {libraries &&
          s.data.libraries.map((name, i) => (
            <button
              key={name}
              className="oc-lib"
              aria-current={s.view === 'library' && s.selectedLibrary === name ? 'page' : undefined}
              onClick={() => {
                s.selectLibrary(name)
                s.go('library')
              }}
            >
              <AudioLines
                size={16}
                style={{ color: ['var(--o-blue)', 'var(--o-orange)', 'var(--o-purple)'][i % 3] }}
              />
              <span>{name}</span>
              <small>{s.catalog[name]?.filter((c) => c.status !== '已排除').length ?? 0}</small>
            </button>
          ))}
      </div>
      <div className="oc-local">
        <div className="oc-local-icon">
          <Headphones size={17} />
        </div>
        <div>
          本地工作区<small>{s.a.canSpeak ? '本机朗读' : '无声模拟'} · 演示模式</small>
        </div>
        <Tool title="重置演示" onClick={() => s.show('reset')}>
          <RotateCcw />
        </Tool>
      </div>
    </aside>
  )
}

function Find({ s, close }: Session & { close: () => void }) {
  const [query, setQuery] = useState('')
  const [index, select] = useState(0)
  const term = query.trim().toLowerCase()
  const results = s.data.projects
    .flatMap((row) => {
      const list: { id: string; name: string; text: string; n?: number }[] = []
      if (row.name.toLowerCase().includes(term)) list.push({ name: row.name, id: row.id, text: row.name })
      if (term)
        row.lines.forEach((l, n) => {
          if (l.text.toLowerCase().includes(term)) list.push({ id: row.id, name: row.name, text: l.text, n })
        })
      return list
    })
    .slice(0, 50)
  function open(i: number) {
    const r = results[i]
    if (r) {
      close()
      s.go('studio', r.id, r.n)
    }
  }
  useEffect(() => {
    document.getElementById('oc-hit-' + index)?.scrollIntoView({ block: 'nearest' })
  }, [index])
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="oc-shade" />
        <Dialog.Content className="oc-palette" aria-describedby={undefined}>
          <Dialog.Title className="sr-only">搜索项目或句子</Dialog.Title>
          <label>
            <Search size={18} />
            <input
              placeholder="搜索项目或句子…"
              value={query}
              aria-label="搜索项目或句子"
              onChange={(e) => {
                setQuery(e.target.value)
                select(0)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) open(index)
                if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                  e.preventDefault()
                  select(Math.max(0, Math.min(results.length - 1, index + (e.key === 'ArrowUp' ? -1 : 1))))
                }
              }}
            />
            <Dialog.Close aria-label="关闭搜索">
              <X size={17} />
            </Dialog.Close>
          </label>
          <div>
            {results.length === 0 && <p>没有匹配的项目或句子</p>}
            {results.map((result, i) => (
              <button
                key={result.id + ':' + result.n}
                id={'oc-hit-' + i}
                className={i === index ? 'chosen' : ''}
                onFocus={() => select(i)}
                onClick={() => open(i)}
              >
                {result.n === undefined ? <FileAudio2 size={17} /> : <AudioLines size={17} />}
                <span>
                  {result.text}
                  {result.n !== undefined && (
                    <small>
                      {result.name} · 第 {result.n + 1} 句
                    </small>
                  )}
                </span>
                {index === i && <CornerDownLeft size={16} />}
              </button>
            ))}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function ProjectTabs({ s }: Session) {
  const [ids, setIds] = useState(() => [
    s.p.id,
    ...s.data.projects
      .filter((r) => r.id !== s.p.id)
      .slice(0, 1)
      .map((r) => r.id),
  ])
  const current = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!ids.includes(s.p.id)) setIds([...ids, s.p.id])
    else current.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [s.p.id, s.view, ids])
  function close(id: string) {
    const rest = ids.filter((v) => v !== id)
    if (id === s.p.id && rest.length) s.go('studio', rest.at(-1))
    setIds(rest)
  }
  return (
    <div hidden={s.view !== 'studio'} className="oc-tabs" role="navigation" aria-label="打开的项目">
      {ids.map((id) => {
        const row = s.data.projects.find((p) => p.id === id)
        if (!row) return null
        return (
          <div
            key={id}
            className={'oc-tab' + (s.p.id === id ? ' selected' : '')}
            ref={id === s.p.id ? current : undefined}
          >
            <button
              title={row.name}
              onClick={() => {
                if (id !== s.p.id) s.go('studio', id)
              }}
              aria-current={id === s.p.id ? 'page' : undefined}
            >
              <FileAudio2 size={15} />
              <span>{row.name}</span>
            </button>
            {ids.length > 1 && (
              <button aria-label={'关闭标签 ' + row.name} onClick={() => close(id)}>
                <X size={13} />
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}

export default function OrcaApp() {
  const s = useStudio()
  const [light, toggle] = useState(() => {
    try {
      return localStorage.getItem(storageKey + '.theme') === 'light'
    } catch {
      return false
    }
  })
  const [search, openSearch] = useState(false)
  const [inspector, setInspector] = useState(true)
  const [mobileRef, setMobileRef] = useState(false)
  const [focus, setFocus] = useState(false)
  const studio = s.view === 'studio'
  const enterSearch = () => {
    s.a.stop()
    s.setDrawer(false)
    openSearch(true)
  }
  useLayoutEffect(() => {
    document.documentElement.classList.toggle('dark', !light)
    try {
      localStorage.setItem(storageKey + '.theme', light ? 'light' : 'dark')
    } catch {
      /* session only */
    }
  }, [light])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setMobileRef(false)
        if (!s.modal && !search) setFocus(false)
      }
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === 'k' &&
        !s.modal &&
        !document.querySelector('[role="dialog"]')
      ) {
        e.preventDefault()
        enterSearch()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  useEffect(() => {
    setMobileRef(false)
  }, [s.p.id, s.view, search])
  function flipFocus() {
    setFocus(!focus)
    s.setDrawer(false)
  }
  const openSide = () => {
    setFocus(false)
    s.setCollapsed(false)
  }
  return (
    <Tooltip.Provider delayDuration={320}>
      <div
        className={
          'shell oc-shell' +
          (s.drawer ? ' drawer' : '') +
          (s.collapsed || (focus && studio) ? ' collapsed' : '') +
          (focus && studio ? ' focus-mode' : '')
        }
      >
        {s.drawer && <button className="oc-mask" onClick={() => s.setDrawer(false)} aria-label="关闭导航" />}
        <nav className="oc-rail" aria-label="导航">
          <div className="oc-logo">
            <AudioWaveform size={24} aria-label="StudioProsody" />
          </div>
          <Tool
            title="配音工作台"
            active={studio}
            onClick={() => {
              s.backToStudio()
              openSide()
            }}
          >
            <FolderClosed />
          </Tool>
          <Tool title="语气库" active={s.view === 'library'} onClick={() => s.go('library')}>
            <LibraryBig />
          </Tool>
          <Tool title="搜索项目或句子" onClick={enterSearch}>
            <Search />
          </Tool>
          <div className="oc-grow" />
          <Tool title={light ? '深色模式' : '浅色模式'} onClick={() => toggle(!light)}>
            {light ? <Moon /> : <Sun />}
          </Tool>
          <Tool title="使用帮助" onClick={() => s.show('help')}>
            <CircleHelp />
          </Tool>
          <Tool title="模型设置" active={s.view === 'settings'} onClick={() => s.go('settings')}>
            <Settings2 />
          </Tool>
        </nav>
        <Sidebar s={s} search={enterSearch} />
        <div className="oc-area">
          <header className="oc-bar">
            <Tool title="打开导航" className="oc-narrow" onClick={() => s.setDrawer(true)}>
              <Menu />
            </Tool>
            <Tool title="展开侧栏" className="oc-expand" onClick={openSide}>
              <PanelLeft />
            </Tool>
            <ProjectTabs s={s} />
            {studio ? (
              <Tool title="新建配音项目" className="oc-addtab" onClick={() => s.show('new')}>
                <Plus />
              </Tool>
            ) : (
              <div className="oc-view-name">
                {s.view === 'library' ? <LibraryBig size={16} /> : <Settings2 size={16} />}
                {s.view === 'library' ? '语气库' : '模型设置'}
              </div>
            )}
            <span className="oc-grow" />
            <span className="oc-demo">{s.a.canSpeak ? '演示' : '无声演示'}</span>
            {s.view !== 'settings' && (
              <div className="oc-save">
                <CheckCheck size={15} />
                {s.saved ? '已保存' : '仅本次'}
              </div>
            )}
            {studio ? (
              <>
                <Tool title="修改项目" className="oc-edit" onClick={() => s.show('edit')}>
                  <SquarePen />
                </Tool>
                <Tool
                  title={focus ? '退出专注' : '专注校对'}
                  className="oc-focus"
                  active={focus}
                  onClick={flipFocus}
                >
                  <Headphones />
                </Tool>
                <Tool
                  title={inspector && !focus ? '收起语气参考' : '展开语气参考'}
                  className="oc-ins-toggle"
                  onClick={() => {
                    setInspector(focus || !inspector)
                    setFocus(false)
                  }}
                >
                  <PanelRight />
                </Tool>
                <Button className="oc-export" size="sm" onClick={() => s.show('export')}>
                  <Download size={15} />
                  导出
                </Button>
              </>
            ) : (
              <Button size="sm" onClick={s.backToStudio}>
                <ArrowLeft />
                {s.staged ? '返回稿件' : '配音台'}
              </Button>
            )}
          </header>
          <main className="main-content">
            {studio && (
              <OrcaDesk
                s={s}
                key={s.p.id}
                inspector={inspector && !focus}
                mobileRef={mobileRef}
                switchMobile={setMobileRef}
              />
            )}
            {s.utilityPages}
          </main>
        </div>
        {s.dialogs}
        {search && <Find s={s} close={() => openSearch(false)} />}
      </div>
    </Tooltip.Provider>
  )
}
