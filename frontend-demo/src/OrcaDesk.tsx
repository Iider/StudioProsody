import { useEffect, useRef } from 'react'
import { Tabs } from 'radix-ui'
import {
  AudioLines,
  BadgeCheck,
  Check,
  ChevronDown,
  CircleCheck,
  Clock,
  Cpu,
  FilePenLine,
  Globe,
  Headphones,
  History,
  Info,
  LoaderCircle,
  Mic,
  Pause,
  Play,
  RefreshCcw,
  RotateCcw,
  Square,
  StickyNote,
  Undo2,
} from 'lucide-react'
import { useInspector } from './Controls'
import { Button } from './OrcaButton'
import { delivery, duration, ordered, pad } from './demo'
import type { StudioState } from './useStudio'
import { Wave } from './Player'
import OrcaPlayer from './OrcaPlayer'
import './orca-desk.css'

type DeskProps = {
  s: StudioState
  inspector: boolean
  mobileRef: boolean
  switchMobile: (active: boolean) => void
}
type Session = Pick<DeskProps, 's'>
function Script({ s, switchMobile, mobileRef }: Pick<DeskProps, 's' | 'switchMobile' | 'mobileRef'>) {
  const { a, p, task, show, go, pool } = s
  const current = useRef<HTMLDivElement>(null)
  const line = p.lines[p.index]
  const used = line.takes.at(-1)!
  const total = p.lines.length
  const ready = p.generated === total
  const status = p.running ? '暂停生成' : p.generated ? '继续生成' : '开始生成'
  const glyphs = p.lines.reduce((n, l) => n + l.text.replace(/\s/g, '').length, 0)
  useEffect(() => {
    const node = current.current
    if (!node) return
    const { top, bottom } = node.getBoundingClientRect()
    const frame = node.parentElement!.getBoundingClientRect()
    if (top < frame.top || bottom > frame.bottom) node.scrollIntoView({ block: 'nearest' })
  }, [p.index, p.id, mobileRef])
  return (
    <section className="oc-script">
      <div className="oc-route">
        <button onClick={() => show('edit')} aria-label="选择音色">
          <Mic />
          {p.voice.split(' · ')[0]}
          <ChevronDown />
        </button>
        <button onClick={() => show('edit')} aria-label="选择语气库">
          <AudioLines />
          <span>{p.lib}</span>
          <ChevronDown />
        </button>
        <button className="oc-engine" aria-label="选择模型" onClick={() => go('speech')}>
          {s.data.settings.engine === 'local' ? <Cpu /> : <Globe />}IndexTTS 2.5
          <ChevronDown />
        </button>
        <span className="oc-grow" />
        {ready ? (
          <span className="oc-ready">
            <CircleCheck />
            已生成 {total}/{total}
          </span>
        ) : (
          <Button size="sm" onClick={task} className="oc-generate">
            {p.running ? <Pause /> : <Play />}
            {status}
          </Button>
        )}
      </div>
      <div className="oc-article">
        <div className="oc-script-head">
          <h1>{p.name}</h1>
          <Button variant="ghost" size="sm" onClick={() => show('edit')} aria-label="编辑稿件">
            <FilePenLine size={15} />
            <span>编辑稿件</span>
          </Button>
        </div>
        <div className="oc-caption">
          {glyphs} 字<span>/</span>
          {new Set(p.lines.map((l) => l.block)).size} 段<span>/</span>
          {total} 句{!ready && <span>已生成 {p.generated} 句</span>}
        </div>
        <div className="oc-lines">
          {p.lines.map((l, i) => {
            const active = p.index === i,
              available = i < p.generated,
              job = l.redo || (p.running && p.generated === i)
            return (
              <div
                key={i}
                ref={active ? current : undefined}
                className={
                  'oc-line' +
                  (active ? ' is-current' : '') +
                  (i && l.block !== p.lines[i - 1].block ? ' new-paragraph' : '')
                }
              >
                <button
                  className="oc-text"
                  aria-pressed={active}
                  onClick={() => {
                    a.stop()
                    a.jump(i)
                  }}
                >
                  <span className="oc-num">
                    {a.playing && active ? <AudioLines size={16} /> : pad(i + 1)}
                  </span>
                  <span>{l.text}</span>
                  <span className="oc-sec">
                    {job ? (
                      <LoaderCircle className="oc-spin" size={15} />
                    ) : available ? (
                      duration(l).toFixed(1) + 's'
                    ) : (
                      <Clock size={14} />
                    )}
                  </span>
                </button>
                {active && (
                  <div className="oc-actions">
                    {available ? (
                      <>
                        <button onClick={() => (a.playing ? a.toggle() : a.listen(i))}>
                          {a.playing ? <Pause /> : <Play fill="currentColor" />}
                          {a.playing ? '暂停' : '播放本句'}
                        </button>
                        <button onClick={() => a.listen(i, true)}>
                          <Headphones />
                          听前后句
                        </button>
                        <button
                          onClick={() => s.redo(used)}
                          disabled={!!line.redo || !pool[used] || pool[used]?.status === '已排除'}
                        >
                          <RefreshCcw className={line.redo ? 'oc-spin' : ''} />
                          {line.redo ? '重做中' : '重新生成'}
                        </button>
                      </>
                    ) : (
                      <span>{job ? '生成中…' : '待生成'}</span>
                    )}
                    <button className="oc-change" onClick={() => switchMobile(true)}>
                      换语气
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}

function Recommendations({ s }: Session) {
  const { p, pool, a } = s
  const i = p.index,
    l = p.lines[i],
    used = l.takes.at(-1)!,
    ready = i < p.generated
  const [intent, feeling, tip] = delivery(l.text)
  const list = ordered(l, pool).slice(0, 5)
  if (ready && !list.includes(used) && pool[used] && pool[used].status !== '已排除') list.splice(4, 1, used)
  return (
    <>
      <div className="oc-reading">
        <div>
          <b>第 {pad(i + 1)} 句</b>
          <span>{intent}</span>
          <i>·</i>
          <span>{feeling}</span>
        </div>
        <p>{tip}</p>
      </div>
      <div className="oc-rec-label">
        <span>推荐样本</span>
        <small>{list.length}</small>
        <span className="oc-grow" />
        <Button size="xs" variant="ghost" disabled={!l.redo && l.takes.length <= 1} onClick={s.undo}>
          <Undo2 />
          {l.redo ? '取消重做' : '撤销'}
        </Button>
      </div>
      {!list.length ? <p className="oc-instruction">暂无样本。请从语气库中恢复样本，或切换语气库。</p> : null}
      {list.map((k) => {
        const clip = pool[k],
          selected = ready && used === k,
          loading = l.redo?.clip === k,
          id = 'ref:' + i + ':' + k,
          playing = a.playingId === id
        const howLong = clip.time ?? clip.text.length / clip.speed
        const preview = () => a.onPreview(id, clip.text, clip.speed / 5)
        return (
          <article
            className={'oc-sample' + (selected ? ' chosen' : '') + (playing ? ' preview' : '')}
            key={k}
          >
            <button
              className="oc-listen"
              aria-label={(playing ? '停止试听' : '试听') + clip.tone}
              onClick={preview}
            >
              {playing ? <Square size={12} fill="currentColor" /> : <Play size={13} fill="currentColor" />}
            </button>
            <div className="oc-meta">
              <div>
                <strong>{clip.tone}</strong>
                {clip.status === '人工验收' ? (
                  <BadgeCheck size={14} aria-label="人工验收" />
                ) : (
                  <small>自动</small>
                )}
                <small className="oc-rate">{clip.speed.toFixed(1)} 字/秒</small>
              </div>
              <button aria-label={'播放样本 ' + clip.tone} className="oc-mini" onClick={preview}>
                <span>
                  <Wave seed={k * 83 + 7} bars={58} />
                </span>
                {howLong.toFixed(1)}s
              </button>
            </div>
            {loading ? (
              <span className="oc-applied">
                <LoaderCircle size={15} className="oc-spin" />
                重做
              </span>
            ) : selected ? (
              <span className="oc-applied">
                <Check size={14} />
                已选
              </span>
            ) : (
              <Button
                className="oc-use"
                variant="ghost"
                size="xs"
                disabled={!ready}
                aria-label={'使用' + clip.tone + '并重做'}
                onClick={() => s.redo(k)}
              >
                使用
              </Button>
            )}
            <button className="oc-quote" title={clip.text} onClick={preview}>
              {clip.text}
            </button>
          </article>
        )
      })}
      <p className="oc-instruction">
        <Info size={13} />
        {!ready
          ? '生成后可更换语气样本。'
          : !list.includes(used)
            ? '原样本已排除，请重新选择。'
            : '使用新样本会自动重做本句，可撤销。'}
      </p>
    </>
  )
}

function HistoryList({ s }: Session) {
  const { a, p, pool } = s
  const l = p.lines[p.index]
  return (
    <div className="oc-history">
      <div className="oc-reading">
        <div>
          <b>第 {pad(p.index + 1)} 句</b>
          <span>版本记录</span>
        </div>
        <p>{l.text}</p>
      </div>
      {p.index >= p.generated ? (
        <p className="oc-instruction">本句尚未生成。</p>
      ) : (
        <>
          {l.redo && (
            <div className="oc-version">
              <LoaderCircle size={16} className="oc-spin" />
              正在重做本句
              <Button size="xs" variant="ghost" onClick={s.undo}>
                取消重做
              </Button>
            </div>
          )}
          {l.takes
            .map((k, n) => {
              const v = pool[k],
                active = n === l.takes.length - 1,
                id = 'version:' + p.index + ':' + n
              return (
                <div className="oc-version" key={n}>
                  <button
                    className="oc-listen"
                    aria-label={'试听第 ' + (n + 1) + ' 版'}
                    onClick={() => a.onPreview(id, l.text, v?.speed / 5 || 1)}
                  >
                    {a.playingId === id ? (
                      <Square size={12} fill="currentColor" />
                    ) : (
                      <Play size={13} fill="currentColor" />
                    )}
                  </button>
                  <div>
                    <b>
                      第 {n + 1} 版 · {v?.tone ?? '原参考'}
                    </b>
                    <small>{duration({ ...l, takes: [k] }).toFixed(1)} 秒</small>
                  </div>
                  {active ? (
                    <span className="oc-applied">
                      <Check size={14} />
                      当前
                    </span>
                  ) : (
                    <Button
                      size="xs"
                      variant="ghost"
                      aria-label={'恢复第 ' + (n + 1) + ' 版'}
                      disabled={!!l.redo || !v || v.status === '已排除'}
                      onClick={() => s.redo(k)}
                    >
                      <RotateCcw />
                      恢复
                    </Button>
                  )}
                </div>
              )
            })
            .reverse()}
          <p className="oc-instruction">恢复旧版会用原语气样本重做本句，保留当前版本。</p>
        </>
      )}
    </div>
  )
}

function Inspector({ s }: Session) {
  return (
    <Tabs.Root defaultValue="samples" className="oc-inspector">
      <Tabs.List aria-label="当前句" className="oc-switch">
        <Tabs.Trigger value="samples">
          <AudioLines size={15} />
          语气参考
        </Tabs.Trigger>
        <Tabs.Trigger value="history">
          <History size={15} />
          版本记录
        </Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content className="oc-list" value="samples">
        <Recommendations s={s} />
      </Tabs.Content>
      <Tabs.Content className="oc-list" value="history">
        <HistoryList s={s} />
      </Tabs.Content>
    </Tabs.Root>
  )
}

export default function OrcaDesk({ s, inspector, mobileRef, switchMobile }: DeskProps) {
  const { split, style, divider } = useInspector('语气参考')
  return (
    <div className="oc-desk">
      <div className="oc-mobile-tabs">
        <button aria-pressed={!mobileRef} onClick={() => switchMobile(false)}>
          <StickyNote size={15} />
          稿件校对
        </button>
        <button aria-pressed={mobileRef} onClick={() => switchMobile(true)}>
          <AudioLines size={16} />第 {s.p.index + 1} 句 · 语气参考
        </button>
      </div>
      <div
        className={'oc-split' + (!inspector ? ' single' : '') + (mobileRef ? ' show-ref' : '')}
        ref={split}
        style={style}
      >
        <Script s={s} switchMobile={switchMobile} mobileRef={mobileRef} />
        {divider}
        <Inspector s={s} />
      </div>
      <OrcaPlayer p={s.p} a={s.a} />
    </div>
  )
}
