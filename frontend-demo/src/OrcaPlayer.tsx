import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronDown,
  ListMusic,
  LoaderCircle,
  Pause,
  Play,
  Repeat1,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { duration, fmt, pad, type Project } from './demo'
import type { PlayerState } from './Player'
import './orca-player.css'

const timestamp = (t: number) => {
  const tenths = Math.round(t * 10)
  return fmt(tenths / 10) + '.' + (tenths % 10)
}

// The demo has no audio buffers. Generate a stable, sentence-specific waveform in a single SVG path.
function bars(seed: number, count: number) {
  let path = ''
  for (let i = 0; i < count; i++) {
    const x = i + seed * 19
    const syllable = Math.abs(
      Math.sin(x * 0.105) * 0.56 + Math.cos(x * 0.21) * 0.34 + Math.sin(x * 0.036) * 0.33,
    )
    const envelope = Math.min(1, (i + 1) / 10, (count - i) / 10)
    const height = 1 + Math.min(21, syllable * envelope * (9 + 17 * Math.abs(Math.sin(x * x * 0.35))))
    path += 'M' + (i + 0.5) + ' ' + (23 - height).toFixed(1) + 'v' + (2 * height).toFixed(1)
  }
  return path
}

export default function OrcaPlayer({ p, a }: { p: Project; a: PlayerState }) {
  const track = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(1000)
  const [scrub, setScrub] = useState<number | null>(null)
  const dragging = useRef(false)
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)))
    observer.observe(track.current!)
    return () => observer.disconnect()
  }, [])

  const { parts, total, interval, ticks } = useMemo(() => {
    const spans = p.lines.map(duration)
    const total = spans.reduce((sum, t) => sum + t, 0)
    let start = 0
    const parts = spans.map((length, index) => {
      const count = Math.max(1, Math.round(((width * length) / total - 4) / 2.4))
      const seed = index + p.lines[index].text.length + (p.lines[index].takes.at(-1) ?? 0) * 11
      const segment = { start, length, count, wave: bars(seed, count) }
      start = Math.round((start + length) * 10) / 10
      return segment
    })
    const minStep = (total * 75) / Math.max(80, width)
    const interval =
      [1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find((t) => t >= minStep) ?? Math.ceil(minStep / 600) * 600
    const ticks = Array.from({ length: Math.ceil(total / interval) }, (_, i) => i * interval)
    return { parts, total, interval, ticks }
  }, [p.lines, width])

  const time = Math.min(total, scrub ?? parts[p.index].start + a.position)
  const locate = (t: number) =>
    Math.max(
      0,
      parts.findLastIndex((part) => part.start <= t),
    )
  const current = scrub === null ? p.index : locate(time)
  const seek = (target: number) => {
    const index = locate(target)
    const part = parts[index]
    a.jump(index, Math.min(target - part.start, part.length - 0.05))
    setScrub(null)
  }
  const status =
    scrub !== null
      ? '定位中'
      : a.playingId
        ? '试听参考中'
        : a.waiting
          ? p.running
            ? '等待生成'
            : '生成已暂停'
          : a.around !== null
            ? '听前后句'
            : a.playing
              ? a.canSpeak
                ? '正在播放'
                : '模拟播放'
              : p.index >= p.generated
                ? '待生成'
                : '已就绪'
  const hint = a.canSpeak ? '使用本机中文朗读' : '当前浏览器没有可用的中文声音，仅模拟进度'

  return (
    <footer className="orc-player" aria-label="配音轨道">
      <div className="orc-track" ref={track}>
        <div className="orc-ruler" aria-hidden="true">
          {ticks.map((t) => (
            <span key={t} style={{ left: (t * 100) / total + '%', width: (interval * 100) / total + '%' }}>
              {((total - t) * width) / total >= 36 && <small>{fmt(t)}</small>}
            </span>
          ))}
        </div>
        <div className="orc-clips" aria-hidden="true">
          {parts.map((part, i) => (
            <div
              key={i}
              className="orc-clip"
              data-current={i === current}
              data-pending={i >= p.generated}
              style={{ width: (part.length * 100) / total + '%' }}
            >
              {i < p.generated && (
                <svg viewBox={'0 0 ' + part.count + ' 46'} preserveAspectRatio="none">
                  <path d={part.wave} stroke="currentColor" strokeWidth=".63" fill="none" />
                </svg>
              )}
            </div>
          ))}
        </div>
        <div className="orc-playhead" style={{ left: (time * 100) / total + '%' }} />
        <input
          type="range"
          min={0}
          max={total}
          step={0.1}
          value={time}
          aria-label="定位播放位置"
          aria-valuetext={'第 ' + (current + 1) + ' 句，' + fmt(time)}
          onPointerDown={() => {
            dragging.current = true
          }}
          onChange={(e) =>
            dragging.current ? setScrub(e.currentTarget.valueAsNumber) : seek(e.currentTarget.valueAsNumber)
          }
          onPointerUp={(e) => {
            dragging.current = false
            seek(e.currentTarget.valueAsNumber)
          }}
          onPointerCancel={() => {
            dragging.current = false
            setScrub(null)
          }}
        />
      </div>
      <div className="orc-tray">
        <div className="orc-progress">
          <span className="orc-clock">
            <strong>{timestamp(time)}</strong> / {timestamp(total)}
          </span>
          <span className="orc-state" role="status" title={hint}>
            第 {pad(current + 1)} / {pad(p.lines.length)} 句 · {status}
          </span>
        </div>
        <div className="orc-transport">
          <button
            type="button"
            aria-label="上一句"
            title="上一句"
            disabled={!p.index}
            onClick={() => a.jump(p.index - 1)}
          >
            <SkipBack size={16} fill="currentColor" />
          </button>
          <button
            type="button"
            className="orc-play"
            aria-label={a.playing ? '暂停播放' : '播放'}
            disabled={!a.playing && !p.generated && !p.running}
            onClick={a.toggle}
          >
            {a.waiting ? (
              <LoaderCircle className="orc-spin" size={19} />
            ) : a.playing ? (
              <Pause size={16} fill="currentColor" />
            ) : (
              <Play size={16} fill="currentColor" />
            )}
          </button>
          <button
            type="button"
            aria-label="下一句"
            title="下一句"
            disabled={p.index === p.lines.length - 1}
            onClick={() => a.jump(p.index + 1)}
          >
            <SkipForward size={16} fill="currentColor" />
          </button>
        </div>
        <div className="orc-options">
          <button
            type="button"
            aria-label="单句播放"
            aria-pressed={a.solo}
            title={a.solo ? '切换为连听' : '切换为单句'}
            onClick={a.mode}
          >
            {a.solo ? <Repeat1 size={16} /> : <ListMusic size={16} />}
            <span>{a.solo ? '单句' : '连听'}</span>
          </button>
          <label className="orc-speed">
            {a.tempo === 1 ? '1.0' : a.tempo}×<ChevronDown size={13} />
            <select
              aria-label="播放速度"
              value={a.tempo}
              onChange={(e) => a.setTempo(Number(e.currentTarget.value))}
            >
              {[0.75, 1, 1.25, 1.5, 2].map((speed) => (
                <option key={speed} value={speed}>
                  {speed}×
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            aria-label={a.muted ? '取消静音' : '静音'}
            title={hint}
            onClick={() => a.setMuted(!a.muted)}
          >
            {a.muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
          </button>
        </div>
      </div>
    </footer>
  )
}
