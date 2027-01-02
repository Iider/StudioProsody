import type { ModelSettings } from './Settings'

export const voices = ['林屿 · 男声', '知夏 · 女声', '云帆 · 男声']
// Preserve the project and library saved by the original Orca preview.
export const storageKey = 'studio-prosody.ui-sandbox.1.orca'
export const clips = [
  { label: '真诚转述', ref: '他一直希望，孩子们可以走得更远。', rate: 1, quality: '人工验收', time: 5.4 },
  {
    label: '温和舒缓',
    ref: '我们不妨慢一点，给自己多一点时间。',
    rate: 0.83,
    quality: '人工验收',
    time: 6.8,
  },
  { label: '轻快自然', ref: '你看，答案其实就藏在这里。', rate: 1.13, quality: '人工验收', time: 4.9 },
  {
    label: '耐心解释',
    ref: '换个角度想，这件事就更容易理解了。',
    rate: 0.91,
    quality: '自动质检',
    time: 6.1,
  },
  {
    label: '坚定强调',
    ref: '我们需要记住的，是这个重要的变化。',
    rate: 1.04,
    quality: '自动质检',
    time: 5.7,
  },
  { label: '亲切开场', ref: '大家好，欢迎来听今天的故事。', rate: 1.07, quality: '人工验收', time: 4.1 },
  { label: '平静叙述', ref: '那天早晨，窗外的雨刚停。', rate: 0.97, quality: '人工验收', time: 4.7 },
  { label: '好奇设问', ref: '你有过这样的经历吗？', rate: 1.02, quality: '自动质检', time: 3.8 },
]
const examples = [
  [
    '考试脑科学',
    [
      '各位好，今天和大家分享一本很有意思的书，叫作《考试脑科学》。',
      '前不久，一位中学校长把这本书推荐给了我。',
      '他希望我们能讲讲这本书，让更多学生找到适合自己的学习方法。',
      '虽然考试不是学习的全部，但掌握学习方法，会让我们受益很久。',
      '读完以后，我一直在想，为什么同样读了一本书，有的人过目不忘，有的人却很快就忘记了？',
      '要理解其中的原因，我们得先从大脑形成记忆的过程说起。',
    ],
  ],
  [
    '清晨的城市',
    [
      '天光刚刚亮起，远处的楼房还笼罩在雾里。',
      '一个个小店陆续开门，早餐摊前冒起了热气。',
      '你上一次停下来听城市的声音，是什么时候？',
      '今天，就让我们跟着第一班电车，重新认识这座城。',
    ],
  ],
  [
    '与时间做朋友',
    [
      '如果每天多出一个小时，你会怎么安排？',
      '有人想学会一门乐器，有人只是想好好吃一顿早餐。',
      '其实，每天只要腾出一点点空隙，就可以从一件小事开始。',
      '重要的，是找到让自己舒服的节奏。',
    ],
  ],
] as const
// 示例讲稿每三句分一段，按段导出时与逐句导出有不同的文件数。
const exampleScript = (rows: readonly string[]) =>
  rows.map((s, i) => (i && i % 3 === 0 ? '\n' + s : s)).join('')
export const sampleText = exampleScript(examples[0][1])
export const narrationSamples: [string, string, number][] = [
  ['推开窗时，院子里的栀子花已经开了。', '舒缓叙述', 4.4],
  ['那是我们第一次一起坐夜车去南方。', '亲切回忆', 4.8],
  ['雨停后，街角的小店又热闹了起来。', '自然陈述', 5.1],
  ['走到山顶，眼前的风景忽然变得开阔了。', '轻快明朗', 5.3],
  ['屋子里很安静，只有钟摆的声音。', '舒缓叙述', 4.1],
]
export type Sample = {
  time?: number
  text: string
  tone: string
  speed: number
  status: '人工验收' | '自动通过' | '已排除'
}
export type Line = {
  rates?: number[]
  text: string
  block: number
  order: number[]
  takes: number[]
  redo?: { clip: number; due: number }
}
export type Project = {
  id: string
  name: string
  lib: string
  voice: string
  lines: Line[]
  index: number
  generated: number
  running: boolean
  nextDue: number
}
export type Demo = { current: string; projects: Project[]; libraries: string[]; settings: ModelSettings }
export function delivery(text: string): [string, string, string, number] {
  if (/[？?]$/.test(text)) return ['设问', '好奇', '句尾稍微上扬，给听众留一点思考时间。', 7]
  if (/希望|愿望|期待/.test(text)) return ['转述期待', '真诚', '放缓语速，突出“希望”的语气，逗号处稍停。', 0]
  if (/虽然|然而|但是/.test(text)) return ['让步转折', '坚定', '前半句轻读，转折后适当强调。', 4]
  if (/各位好|大家好|欢迎/.test(text)) return ['开场介绍', '亲切', '语调明亮自然，介绍主题时稍作停顿。', 5]
  if (/原因|原来|其实|答案/.test(text)) return ['解释说明', '耐心', '放慢节奏，突出关键结论。', 3]
  return ['平稳叙述', '自然', '保持平稳语速，按照句意自然停顿。', 6]
}
export function makeLines(input: string): Line[] {
  return input
    .trim()
    .split(/\r?\n/)
    .filter((v) => v.trim())
    .flatMap((p, block) => {
      const units = p.trim().match(/[^。！？!?]+[。！？!?]*[”’」』）]*|[。！？!?]+/gu) ?? []
      return units
        .filter((t) => t.trim())
        .map((t) => {
          const text = t.trim(),
            ref = delivery(text)[3]
          return { text, block, order: [...new Set([ref, 1, 2, 3, 4, 6])].slice(0, 5), takes: [ref] }
        })
    })
}
export function ordered(l: Line, pool: Sample[]) {
  const items = Array.from(new Set([...l.order, ...pool.map((_, i) => i)])).filter(
    (i) => pool[i] && pool[i].status !== '已排除',
  )
  const target = l.order[0]
  return items.sort((a, b) =>
    a === target
      ? -1
      : b === target
        ? 1
        : Number(pool[b].status === '人工验收') - Number(pool[a].status === '人工验收'),
  )
}

export function duration(l: Line) {
  const key = l.takes.at(-1)!
  const rate = l.rates?.[key] ?? clips[key]?.rate ?? 1
  return Math.max(1.6, Math.round(((l.text.replace(/\s/g, '').length / 5.15 + 0.28) * 10) / rate) / 10)
}
export const fmt = (time: number) =>
  [Math.floor(time / 60), Math.floor(time % 60)].map((v) => String(v).padStart(2, '0')).join(':')
export const pad = (n: number) => String(n).padStart(2, '0')
export function initial(): Demo {
  return {
    current: 'book0',
    libraries: ['知识讲解', '自然叙述', '访谈对话'],
    settings: {
      mode: 'basic',
      model: 'Qwen3-8B',
      endpoint: 'http://localhost:11434/v1',
      engine: 'local',
      enginePath: './models/IndexTTS-2.5',
      voice: voices[0],
      strength: 0.82,
    },
    projects: examples.map(([name, rows], i) => {
      const lines = makeLines(exampleScript(rows))
      if (i === 1) {
        // 《清晨的城市》用自然叙述库的样本编号和语速。
        const picks = [0, 2, 1, 3]
        const rates = narrationSamples.map(([, , speed]) => speed / 5)
        lines.forEach((line, j) => {
          line.takes = [picks[j]]
          line.order = [picks[j]]
          line.rates = rates
        })
      }
      return {
        name,
        id: 'book' + i,
        lib: i === 1 ? '自然叙述' : '知识讲解',
        voice: voices[i],
        lines,
        generated: lines.length,
        index: i ? 0 : 2,
        running: false,
        nextDue: 0,
      }
    }),
  }
}
export function loadDemo(): Demo {
  try {
    const d = JSON.parse(localStorage.getItem(storageKey) ?? 'null') as Demo | null
    if (d?.projects.some((p) => p.id === d.current && p.lines.length > 0)) {
      return { ...d, projects: d.projects.map((p) => ({ ...p, nextDue: Date.now() + 1200 })) }
    }
  } catch {
    /* 浏览器禁用存储时依然可以试用。 */
  }
  return initial()
}
export function advance(p: Project, now: number): Project {
  let result = p
  if (p.running && now >= p.nextDue) {
    const generated = Math.min(p.lines.length, p.generated + 1)
    result = { ...result, generated, running: generated < p.lines.length, nextDue: now + 2300 }
  }
  if (p.lines.some((l) => l.redo && l.redo.due <= now)) {
    result = {
      ...result,
      lines: p.lines.map((l) =>
        l.redo && l.redo.due <= now ? { ...l, takes: l.takes.concat(l.redo.clip), redo: undefined } : l,
      ),
    }
  }
  return result
}
