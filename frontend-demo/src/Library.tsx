import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  AudioLines,
  BadgeCheck,
  Ban,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  FileAudio2,
  Headphones,
  ListFilter,
  Mic2,
  Play,
  Plus,
  RotateCcw,
  Search,
  Square,
  Undo2,
  X,
} from 'lucide-react'
import { Button } from './OrcaButton'
import { Modal, SelectField, Tick, useInspector } from './Controls'
import { Wave } from './Player'
import { clips as referenceClips, narrationSamples, storageKey } from './demo'
import './library.css'

type LibraryProps = {
  libraries: string[]
  selected: string
  setSelected: (name: string) => void
  onAdd: (names: string[]) => void
  onPreview: (id: string, text: string, rate?: number) => void
  onCatalog?: (libName: string, samples: Sample[]) => void
  playingId: string | null
  notify: (message: string) => void
}
type Sample = { text: string; tone: string; speed: number; status: Status; time?: number; previous?: Status }
type Status = '人工验收' | '自动通过' | '已排除'
type Catalog = Record<string, Sample[]>
const clips = (...items: [string, string, number][]): Sample[] =>
  items.map(([text, tone, speed]) => ({ text, tone, speed, status: '自动通过' }))

const examples: Sample[][] = [
  referenceClips.map((c) => ({
    text: c.ref,
    tone: c.label,
    speed: c.rate * 5,
    time: c.time,
    status: c.quality === '人工验收' ? '人工验收' : '自动通过',
  })),
  clips(...narrationSamples),
  clips(
    ['当时是什么让你决定留下来的？', '好奇追问', 5.2],
    ['说实话，我一开始也没有十足的把握。', '真诚回应', 4.9],
    ['这个比喻很有意思，能再展开讲讲吗？', '温和提问', 4.6],
    ['我想，答案或许就藏在这段经历里。', '解释收束', 4.7],
  ),
]
const imports = [
  clips(
    ['今天我们从一个有趣的问题说起。', '开场介绍', 5.0],
    ['让我们回到最开始的那张照片。', '轻快引导', 5.3],
  ),
  clips(
    ['我最初的想法，是给孩子们留一点自由的时间。', '平静叙述', 4.7],
    ['那一刻我才明白，好奇心有多么重要。', '强调重点', 4.6],
    ['这也是我一直坚持下来的原因。', '解释收束', 5.0],
  ),
  clips(
    ['你还记得第一次上讲台是什么感受吗？', '好奇追问', 5.1],
    ['我觉得这个故事特别有意思。', '真诚回应', 4.9],
  ),
]
const sourceNames = ['朗读练习', '嘉宾', '主持人']
const filters = ['全部', '人工验收', '自动通过', '已排除'] as const
const libraryKey = storageKey + '.library'

function loadCatalog(libraries: string[]): Catalog {
  let stored: Catalog = {}
  try {
    stored = JSON.parse(localStorage.getItem(libraryKey) || '{}') ?? {}
  } catch {
    /* 禁用存储时在内存中保留演示状态。 */
  }
  return Object.fromEntries(
    libraries.map((name, i) => [name, Array.isArray(stored[name]) ? stored[name] : (examples[i] ?? [])]),
  )
}

function StatusLabel({ status }: { status: Status }) {
  const Icon = status === '人工验收' ? BadgeCheck : status === '自动通过' ? CircleCheck : Ban
  return (
    <span className="lib-status" data-status={status}>
      <Icon size={14} />
      {status}
    </span>
  )
}

function PlayIcon({ active }: { active: boolean }) {
  const Icon = active ? Square : Play
  return <Icon size={13} fill="currentColor" />
}

export default function Library({
  libraries,
  selected,
  setSelected,
  onAdd,
  onPreview,
  playingId,
  notify,
  onCatalog,
}: LibraryProps) {
  const { split, style, divider } = useInspector('录音详情')
  const [keyword, setKeyword] = useState('')
  const [filter, setFilter] = useState<(typeof filters)[number]>('全部')
  const [catalog, setCatalog] = useState(() => loadCatalog(libraries))
  const sent = useRef<Catalog>({})
  const [open, setOpen] = useState(false)
  const [long, setLong] = useState(true)
  const [speakers, setSpeakers] = useState([true, true])
  const [names, setNames] = useState(sourceNames)
  const [picked, setPicked] = useState(0)
  const [showDetail, setShowDetail] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    setPicked(0)
    setShowDetail(false)
    setKeyword('')
    setFilter('全部')
  }, [selected])

  useEffect(() => {
    try {
      localStorage.setItem(libraryKey, JSON.stringify(catalog))
    } catch {
      /* 无存储权限时仍可使用。 */
    }
  }, [catalog])

  useEffect(() => {
    if (!onCatalog) return
    for (const [name, samples] of Object.entries(catalog)) {
      if (sent.current[name] !== samples) onCatalog(name, samples)
    }
    sent.current = catalog
  }, [catalog, onCatalog])

  const current = libraries.includes(selected) ? selected : libraries[0]
  const samples = catalog[current] ?? []
  const rows = samples
    .map((clip, index) => ({
      ...clip,
      seconds: (clip.time ?? clip.text.replace(/[^\u4e00-\u9fa5]/g, '').length / clip.speed).toFixed(1),
      number: `${String(libraries.indexOf(current) + 1).padStart(2, '0')}_${String(index + 1).padStart(3, '0')}`,
      id: `lib:${current}:${index}`,
      index,
    }))
    .filter(
      (row) =>
        (filter === '全部' || row.status === filter) &&
        [row.text, row.tone, row.number].some((t) => t.includes(keyword.trim())),
    )

  const position = Math.max(
    0,
    rows.findIndex((row) => row.index === picked),
  )
  const item = rows[position]
  const checked = item?.status === '人工验收'
  const excluded = item?.status === '已排除'
  const active = item?.id === playingId

  useEffect(() => {
    list.current?.scrollTo(0, 0)
  }, [keyword, selected, filter])

  const stopPreview = () => {
    if (playingId?.startsWith('lib:')) onPreview(playingId, '')
  }
  const selectLibrary = (name: string) => {
    stopPreview()
    if (selected === name) {
      setKeyword('')
      setFilter('全部')
    } else setSelected(name)
  }
  const updateStatus = (index: number, next: Status) => {
    stopPreview()
    if (filter !== '全部') {
      setPicked((rows[position + 1] ?? rows[position - 1])?.index ?? 0)
      if (rows.length === 1) setShowDetail(false)
    }
    setCatalog((old) => ({
      ...old,
      [current]: old[current].map((clip, key) =>
        key !== index
          ? clip
          : {
              ...clip,
              status: next,
              previous: next === '已排除' ? clip.status : undefined,
            },
      ),
    }))
    notify(
      next === '已排除'
        ? '已排除，随时可在「已排除」中恢复'
        : excluded
          ? '已恢复录音，状态为' + next
          : next === '人工验收'
            ? '已验收，匹配时优先推荐'
            : '已恢复为自动通过',
    )
  }

  const selectedSources = long ? [1, 2].filter((i) => speakers[i - 1]) : [0]
  const newNames = selectedSources.map((i) => names[i].trim())
  const invalid = !newNames.length
    ? '至少选一位说话人'
    : newNames.includes('')
      ? '请填写语气库名称'
      : new Set(newNames).size < newNames.length || newNames.some((n) => libraries.includes(n))
        ? '语气库名称重复，请修改'
        : ''
  const create = () => {
    if (invalid) return
    setCatalog((old) => ({
      ...old,
      ...Object.fromEntries(selectedSources.map((i) => [names[i].trim(), imports[i]])),
    }))
    onAdd(newNames)
    setOpen(false)
    selectLibrary(newNames[0])
    notify(
      `已新建 ${newNames.length} 个语气库，导入 ${selectedSources.reduce((n, i) => n + imports[i].length, 0)} 条示例录音`,
    )
  }
  const openImport = () => {
    stopPreview()
    setNames(
      sourceNames.map((name) => {
        let n = 1
        while (libraries.includes(n === 1 ? name : name + n)) n++
        return n === 1 ? name : name + n
      }),
    )
    setSpeakers([true, true])
    setLong(true)
    setOpen(true)
  }
  const closeImport = () => {
    stopPreview()
    setOpen(false)
  }
  const nameInput = (i: number) => (
    <input
      aria-label={sourceNames[i] + '的库名称'}
      placeholder="输入库名"
      value={names[i]}
      maxLength={20}
      disabled={i > 0 && !speakers[i - 1]}
      className="oc-input"
      onChange={(e) => setNames(names.map((n, k) => (k === i ? e.target.value : n)))}
    />
  )
  const listen = (id: string, sample: Sample, label: string) => (
    <Button
      variant="ghost"
      size="xs"
      className="lib-listen"
      aria-label={id === playingId ? '停止试听' : label + ' · ' + sample.text}
      onClick={() => onPreview(id, sample.text, sample.speed / 5)}
    >
      <PlayIcon active={id === playingId} />
      {id === playingId ? '停止' : label}
    </Button>
  )
  const step = (next: number) => {
    stopPreview()
    setPicked(rows[next].index)
    list.current?.children[next]?.scrollIntoView({ block: 'nearest' })
  }

  return (
    <section className="lib-page" aria-label="语气库" data-details={!!item && showDetail}>
      <header className="lib-tools">
        <div className="lib-choice">
          <SelectField label="语气库" value={current} options={libraries} onChange={selectLibrary} />
        </div>
        <span className="lib-count">{samples.filter((c) => c.status !== '已排除').length} 条可用</span>
        <div className="lib-search">
          <Search size={15} />
          <input
            className="oc-input"
            aria-label="搜索参考录音"
            placeholder="搜索文字、语气或编号"
            value={keyword}
            onChange={(e) => {
              stopPreview()
              setKeyword(e.target.value)
            }}
          />
          {keyword && (
            <Button variant="ghost" size="icon-xs" aria-label="清除搜索" onClick={() => setKeyword('')}>
              <X />
            </Button>
          )}
        </div>
        <Button size="sm" onClick={openImport}>
          <Plus />
          新建语气库
        </Button>
      </header>
      <div ref={split} style={style} className="lib-work">
        <div className="lib-left">
          <div className="lib-filters" aria-label="验收状态" role="group">
            {filters.map((f) => (
              <button
                key={f}
                aria-label={f}
                aria-pressed={filter === f}
                onClick={() => {
                  stopPreview()
                  setFilter(f)
                }}
              >
                {f}
                <small>{f === '全部' ? samples.length : samples.filter((c) => c.status === f).length}</small>
              </button>
            ))}
          </div>
          <div className="lib-list" ref={list}>
            {rows.map((row) => (
              <div key={row.id} className="lib-row" data-picked={row.id === item.id}>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  className="lib-play"
                  aria-label={row.id === playingId ? '停止试听' : '试听' + row.text}
                  aria-pressed={row.id === playingId}
                  onClick={() => {
                    setPicked(row.index)
                    onPreview(row.id, row.text, row.speed / 5)
                  }}
                >
                  <PlayIcon active={row.id === playingId} />
                </Button>
                <button
                  className="lib-pick"
                  aria-pressed={row.id === item.id}
                  onClick={() => {
                    if (row.id !== playingId) stopPreview()
                    setPicked(row.index)
                    setShowDetail(true)
                  }}
                >
                  <span className="lib-copy">
                    {row.text}
                    <small>
                      {row.number}
                      <span>{row.tone}</span>
                      {row.seconds} 秒
                    </small>
                  </span>
                  <StatusLabel status={row.status} />
                  <ChevronRight className="lib-mobile" size={15} />
                </button>
              </div>
            ))}
            {!rows.length && (
              <div className="lib-empty">
                <ListFilter size={23} />
                <p>{keyword ? '没有符合条件的录音' : '当前分类暂无录音'}</p>
                <Button size="sm" variant="outline" onClick={() => selectLibrary(current)}>
                  查看全部
                </Button>
              </div>
            )}
          </div>
        </div>
        {item && divider}
        {item && (
          <aside className="lib-inspector" aria-label="录音详情">
            <header className="lib-head">
              <Button
                size="icon-sm"
                variant="ghost"
                className="lib-mobile"
                aria-label="返回列表"
                onClick={() => setShowDetail(false)}
              >
                <ArrowLeft />
              </Button>
              <AudioLines size={16} />
              录音详情
              <small>
                {position + 1} / {rows.length}
              </small>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="上一条"
                disabled={!position}
                onClick={() => step(position - 1)}
              >
                <ChevronLeft />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="下一条"
                disabled={position === rows.length - 1}
                onClick={() => step(position + 1)}
              >
                <ChevronRight />
              </Button>
            </header>
            <div className="lib-detail">
              <div className="lib-figure">
                <FileAudio2 size={15} />
                {item.number}.wav
              </div>
              <p>{item.text}</p>
              <button
                className="lib-track"
                aria-pressed={active}
                aria-label={active ? '停止试听当前录音' : '试听当前录音'}
                onClick={() => onPreview(item.id, item.text, item.speed / 5)}
              >
                <span>
                  <PlayIcon active={active} />
                </span>
                <Wave seed={item.index * 83 + 7} bars={64} />
                {item.seconds}s
              </button>
            </div>
            <dl className="lib-info">
              <dt>语气</dt>
              <dd>{item.tone}</dd>
              <dt>语速</dt>
              <dd>{item.speed.toFixed(1)} 字/秒</dd>
              <dt>状态</dt>
              <dd>
                <StatusLabel status={item.status} />
              </dd>
            </dl>
            <div className="lib-review">
              <p>
                {excluded
                  ? '这条录音已停止参与语气匹配。'
                  : checked
                    ? '匹配语气时，优先推荐已验收的录音。'
                    : '已通过自动质检，试听确认后可标为人工验收。'}
              </p>
              <div>
                {excluded ? (
                  <Button size="sm" onClick={() => updateStatus(item.index, item.previous ?? '自动通过')}>
                    <RotateCcw />
                    恢复
                  </Button>
                ) : (
                  <>
                    <Button
                      size="sm"
                      variant={checked ? 'outline' : 'default'}
                      onClick={() => updateStatus(item.index, checked ? '自动通过' : '人工验收')}
                    >
                      {checked ? (
                        <>
                          <Undo2 />
                          撤销验收
                        </>
                      ) : (
                        <>
                          <Check />
                          验收
                        </>
                      )}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="lib-omit"
                      onClick={() => updateStatus(item.index, '已排除')}
                    >
                      <Ban />
                      排除
                    </Button>
                  </>
                )}
              </div>
            </div>
          </aside>
        )}
      </div>
      {open && (
        <Modal
          title="新建语气库"
          description="使用内置示例演示建库，不读取或上传本机文件。"
          close={closeImport}
          wide
          actions={
            <>
              <Button variant="ghost" size="sm" onClick={closeImport}>
                取消
              </Button>
              <Button size="sm" disabled={!!invalid} onClick={create}>
                {long && newNames.length > 1 ? `建立 ${newNames.length} 个语气库` : '建立语气库'}
              </Button>
            </>
          }
        >
          <div className="lib-import">
            <div className="lib-filters" role="group" aria-label="导入方式">
              {[true, false].map((type) => (
                <button
                  key={String(type)}
                  aria-pressed={long === type}
                  onClick={() => {
                    stopPreview()
                    setLong(type)
                  }}
                >
                  {type ? (
                    <>
                      <Mic2 size={15} />
                      长录音
                    </>
                  ) : (
                    <>
                      <FileAudio2 size={15} />
                      WAV + TXT
                    </>
                  )}
                </button>
              ))}
            </div>
            {long ? (
              <>
                <div className="lib-source">
                  <Headphones size={16} />
                  教育访谈.wav<small>识别出 2 位说话人</small>
                </div>
                <p>选择要保留的说话人，分别为他们命名。</p>
                {[1, 2].map((i) => (
                  <div className="lib-speaker" key={i}>
                    <Tick
                      checked={speakers[i - 1]}
                      onChange={(on) => setSpeakers(speakers.map((v, k) => (k === i - 1 ? on : v)))}
                    >
                      {sourceNames[i]} · {imports[i].length} 条
                    </Tick>
                    {listen('lib:who:' + i, imports[i][0], '试听')}
                    {nameInput(i)}
                  </div>
                ))}
                <div className="lib-test">
                  <div>
                    <Ban size={15} />
                    已排除非人声 2 段、多人同时说话 1 段
                  </div>
                  <div>
                    <CircleCheck size={15} />2 段含配乐或噪声，提取人声后通过质检
                  </div>
                  <div className="lib-compare">
                    {listen('lib:clean:0', imports[1][0], '听原声')}
                    {listen('lib:clean:1', imports[1][0], '听处理版')}
                    <small>处理效果仅作示意</small>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="lib-source">
                  <FileAudio2 size={16} />
                  朗读练习<small>按同名文件配对</small>
                </div>
                <div className="lib-pairs">
                  {['A01', 'A02', 'A03'].map((item, i) => (
                    <div key={item}>
                      <span>{item}.wav</span>
                      <ChevronRight size={14} />
                      <span>{i === 2 ? '缺少 TXT' : item + '.txt'}</span>
                      <span>{i === 2 ? '暂不导入' : '质检通过'}</span>
                    </div>
                  ))}
                </div>
                <label>新语气库名称{nameInput(0)}</label>
              </>
            )}
            {invalid && (
              <div role="alert" className="lib-alert">
                {invalid}
              </div>
            )}
          </div>
        </Modal>
      )}
    </section>
  )
}
