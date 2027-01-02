import { useEffect, useMemo, useRef, useState } from 'react'
import { clips, duration, type Project } from './demo'

const synth = typeof window === 'undefined' ? undefined : window.speechSynthesis
const choices = () =>
  synth?.getVoices().filter((v) => v.localService && /^zh[-_](CN|Hans)/i.test(v.lang)) ?? []

export function usePlayer(project: Project, select: (index: number) => void) {
  const [local, setLocal] = useState<SpeechSynthesisVoice[]>([])
  const [playing, setPlaying] = useState(false)
  const [tempo, setTempo] = useState(1)
  const [muted, setMuted] = useState(false)
  const [solo, setSolo] = useState(false)
  const [preview, setPreview] = useState<{ id: string; text: string; rate: number; voice?: string } | null>(
    null,
  )
  const [position, setPosition] = useState(0)
  const [fail, setFail] = useState(false)
  const [seekId, setSeekId] = useState(0)
  const [around, setAround] = useState<number | null>(null)
  const offset = useRef(0)
  const p = project,
    i = p.index,
    line = p.lines[i]
  const ready = i < p.generated
  const waiting = playing && !ready
  const key = line.takes.at(-1)!
  const clipRate = line.rates?.[key] ?? clips[key]?.rate ?? 1
  const length = duration(line)
  const selectRef = useRef(select)
  selectRef.current = select
  const voice = preview?.voice ?? p.voice
  const activeVoice =
    local.find((v) =>
      voice.includes('女') ? /Huihui|Xiaoxiao|Xiaoyi/i.test(v.name) : /Kangkang|Yunxi|Yunyang/i.test(v.name),
    ) ?? local[0]

  useEffect(() => {
    if (!synth) return
    const update = () => setLocal(choices())
    synth.addEventListener('voiceschanged', update)
    // 部分浏览器只在首次读取声音列表时派发事件。
    update()
    return () => synth.removeEventListener('voiceschanged', update)
  }, [])
  function seek(to: number) {
    offset.current = to
    setPosition(to)
    setSeekId((k) => k + 1)
  }
  function jump(index: number, to = 0) {
    setPreview(null)
    setAround(null)
    select(index)
    seek(to)
  }
  function stop(reset = false) {
    setPlaying(false)
    setPreview(null)
    setAround(null)
    if (reset) seek(0)
  }
  function listen(index: number, context = false) {
    setSolo(!context)
    jump(context ? Math.max(0, index - 1) : index)
    setAround(context ? index : null)
    setPlaying(true)
  }
  function toggle() {
    setPreview(null)
    setPlaying((v) => !v)
  }
  function onPreview(id: string, text: string, rate = 1, voice?: string) {
    stop()
    if (preview?.id !== id) setPreview({ id, text, rate, voice })
  }
  function mode() {
    setSolo((s) => !s)
    setAround(null)
  }
  const playingId = preview?.id ?? null
  useEffect(() => {
    if (!preview && (!playing || !ready)) return
    let live = true,
      ended = false,
      timer = 0
    const speed = preview ? preview.rate : tempo * clipRate
    const full = preview ? Math.max(1.4, preview.text.length / 5 / preview.rate) : length
    const from = preview ? 0 : Math.min(offset.current, full - 0.05)
    const text = preview?.text ?? line.text.slice(Math.floor((from / full) * line.text.length))
    const clock = performance.now()
    function finish() {
      if (!live || ended) return
      ended = true
      clearInterval(timer)
      if (preview) {
        setPreview(null)
        return
      }
      offset.current = 0
      setPosition(0)
      if (around !== null && i >= Math.min(p.lines.length - 1, around + 1)) {
        setPlaying(false)
        selectRef.current(around)
        setAround(null)
      } else if ((solo && around === null) || i === p.lines.length - 1) setPlaying(false)
      else selectRef.current(i + 1)
    }
    let voiced = false
    if (activeVoice && !muted && !fail && synth) {
      try {
        const u = new SpeechSynthesisUtterance(text)
        u.voice = activeVoice
        u.lang = activeVoice.lang
        u.rate = speed
        u.pitch =
          preview && !preview.voice ? 1 : voice.includes('女') ? 1.15 : voice.includes('云帆') ? 0.85 : 0.98
        u.onend = finish
        u.onerror = () => {
          if (live) setFail(true)
        }
        synth.speak(u)
        voiced = true
      } catch {
        setFail(true)
      }
    }
    timer = window.setInterval(() => {
      const next = from + ((performance.now() - clock) / 1000) * (preview ? 1 : tempo)
      if (!preview) {
        offset.current = Math.min(next, full - 0.04)
        setPosition(offset.current)
      }
      if (next >= full && (!voiced || next > full + Math.max(3, full * 0.4))) finish()
    }, 65)
    return () => {
      live = false
      clearInterval(timer)
      if (voiced) synth?.cancel()
    }
  }, [
    line.text,
    clipRate,
    i,
    playing,
    ready,
    tempo,
    muted,
    solo,
    around,
    preview,
    activeVoice,
    seekId,
    fail,
    length,
    p.lines.length,
    voice,
  ])
  return {
    playing,
    waiting,
    position,
    playingId,
    solo,
    around,
    muted,
    tempo,
    stop,
    toggle,
    onPreview,
    jump,
    listen,
    mode,
    setTempo,
    setMuted,
    canSpeak: !!activeVoice && !fail,
  }
}

export type PlayerState = ReturnType<typeof usePlayer>

export function Wave({ seed, bars = 48 }: { seed: number; bars?: number }) {
  const heights = useMemo(
    () =>
      Array.from({ length: bars }, (_, j) => {
        const k = j + seed * 29
        const strength = Math.abs(
          Math.sin(0.081 * k) + 0.36 * Math.cos(0.19 * k) + 0.28 * Math.sin(0.048 * k),
        )
        return (
          5 +
          Math.min(
            94,
            strength *
              (32 + 48 * Math.abs(Math.sin(k * k * 1.7 + 0.27))) *
              (0.35 + 0.65 * Math.abs(Math.cos(0.73 * k))),
          )
        )
      }),
    [seed, bars],
  )
  return (
    <svg
      viewBox={`0 0 ${bars * 4} 100`}
      width="100%"
      height="100%"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {heights.map((h, j) => (
        <rect key={j} x={j * 4 + 0.6} y={50 - h / 2} width="2.65" height={h} rx="1.325" fill="currentColor" />
      ))}
    </svg>
  )
}
