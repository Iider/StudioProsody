import { useState } from 'react'
import { Button } from './OrcaButton'
import { Modal, SelectField, Tick } from './Controls'
import { FileText, FolderOutput, Play } from 'lucide-react'
import { type Demo, type Project, makeLines, voices, duration, sampleText, fmt, storageKey } from './demo'

export function Editor({
  d,
  existing,
  close,
  submit,
  config,
  hidden,
}: {
  hidden: boolean
  d: Demo
  existing?: Project
  close: () => void
  submit: (p: Project) => void
  config: () => void
}) {
  const [name, setName] = useState(existing?.name ?? '')
  const [text, setText] = useState(
    existing?.lines
      .map((l, i) => (i && existing.lines[i - 1].block !== l.block ? '\n' : '') + l.text)
      .join('') ?? '',
  )
  const [lib, setLib] = useState(existing?.lib ?? d.libraries[0])
  const [voice, setVoice] = useState(existing?.voice ?? d.settings.voice)
  const lines = makeLines(text)
  const same =
    existing &&
    existing.lines.length === lines.length &&
    existing.voice === voice &&
    existing.lib === lib &&
    lines.every((l, i) => l.text === existing.lines[i].text)
  const apply = (run: boolean) => {
    const p: Project = {
      name: name.trim() || lines[0].text.slice(0, 15),
      id: existing?.id ?? 'draft' + Date.now(),
      lib,
      voice,
      index: same ? existing.index : 0,
      lines: same ? lines.map((l, i) => ({ ...existing.lines[i], block: l.block })) : lines,
      generated: same ? existing.generated : 0,
      running: run || !!(same && existing.running),
      nextDue: Date.now() + 1200,
    }
    submit(p)
  }
  if (hidden) return null
  const basic = d.settings.mode === 'basic'
  return (
    <Modal
      wide
      title={existing ? '编辑项目' : '新建项目'}
      close={close}
      actions={
        <>
          <Button variant="ghost" onClick={close}>
            取消
          </Button>
          <Button
            variant={same ? 'default' : 'outline'}
            disabled={!lines.length}
            onClick={() => apply(false)}
          >
            {same ? '保存修改' : '保存草稿'}
          </Button>
          {!same && (
            <Button disabled={!lines.length} onClick={() => apply(true)}>
              <Play size={15} fill="currentColor" />
              开始生成
            </Button>
          )}
        </>
      }
    >
      <label className="oc-field">
        项目名称
        <input
          className="oc-input"
          aria-label="项目名称"
          value={name}
          maxLength={48}
          placeholder="不填写则使用稿件首句"
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <div className="oc-script-entry">
        <div className="draft-caption">
          <label htmlFor="new-copy">稿件内容</label>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setText(sampleText)
              if (!name) setName('考试脑科学 · 练习稿')
            }}
          >
            <FileText size={15} />
            填入示例稿
          </Button>
        </div>
        <textarea
          className="oc-input"
          id="new-copy"
          rows={6}
          maxLength={20000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="粘贴稿件，按标点分句，回车分段。请使用测试内容。"
        />
        <span className="form-note">
          {text.replace(/\s/g, '').length} 字 · {lines.length} 句
          {existing && !same ? '　修改稿件或更换语气库、音色会重置本项目的模拟成品。' : ''}
        </span>
      </div>
      <div className="choices">
        <div className="oc-field">
          语气库
          <SelectField label="语气库" value={lib} options={d.libraries} onChange={setLib} />
        </div>
        <div className="oc-field">
          讲述音色
          <SelectField label="讲述音色" value={voice} options={voices} onChange={setVoice} />
        </div>
      </div>
      <div className="sp-hint">
        <div>
          <b>{basic ? '使用基础模式' : d.settings.model} · IndexTTS 2.5</b>
          <p>{basic ? '未配置大模型，使用标点和句式匹配示例。' : '按示例模拟上下文分析，不调用真实模型。'}</p>
        </div>
        <Button size="sm" variant="ghost" onClick={config}>
          去配置
        </Button>
      </div>
    </Modal>
  )
}
const formats = ['整篇音频', '逐句字幕', '分句音频', '分段音频', '语气匹配清单']
export function ExportDialog({
  p,
  close,
  notify,
}: {
  p: Project
  close: () => void
  notify: (t: string) => void
}) {
  const [exportList, setExport] = useState([true, true, false, false, false])
  const paragraphs = new Set(p.lines.map((l) => l.block)).size
  const names = ['WAV', 'SRT', p.lines.length + ' 个 WAV', paragraphs + ' 个 WAV', 'CSV']
  const amount = exportList.filter(Boolean).length
  const start = p.lines.slice(0, p.index).reduce((t, l) => t + duration(l), 0)
  const last = start + duration(p.lines[p.index])
  const total = p.lines.reduce((t, l) => t + duration(l), 0)
  const blocked = p.generated < p.lines.length || p.lines.some((l) => l.redo)
  const stamp = (t: number) => fmt(t) + '.' + (Math.round(t * 10) % 10)
  return (
    <Modal
      title="导出成品"
      close={close}
      actions={
        <>
          <Button variant="ghost" onClick={close}>
            取消
          </Button>
          <Button
            disabled={!amount || blocked}
            onClick={() => {
              notify('模拟导出 ' + amount + ' 项完成，未写入文件')
              close()
            }}
          >
            <FolderOutput size={16} />
            模拟导出 {amount} 项
          </Button>
        </>
      }
    >
      <div className="draft-caption">
        <strong>{p.name}</strong>
        <span>
          {p.lines.length} 句 · {stamp(total)}
        </span>
      </div>
      {formats.map((t, i) => (
        <div className="export-option" key={t}>
          <Tick
            checked={exportList[i]}
            onChange={(v) => setExport(exportList.map((x, j) => (i === j ? v : x)))}
          >
            {t}
          </Tick>
          <span>{names[i]}</span>
        </div>
      ))}
      {blocked ? (
        <div className="sp-hint">还有未完成的句子，生成完成后才能导出。</div>
      ) : (
        <div className="sp-hint">
          <div>
            <b>
              第 {p.index + 1} 句 · 第 {p.lines[p.index].takes.length} 版
            </b>
            <p>
              {stamp(start)} — {stamp(last)}　{p.lines[p.index].text}
            </p>
            {p.index + 1 < p.lines.length && <p>下一句从 {stamp(last)} 开始</p>}
          </div>
        </div>
      )}
      <span className="form-note">演示模式仅预览文件清单和模拟时间，不会下载文件。</span>
    </Modal>
  )
}
export function ResetDialog({ close }: { close: () => void }) {
  return (
    <Modal
      title="恢复初始演示数据？"
      close={close}
      actions={
        <>
          <Button variant="ghost" onClick={close}>
            取消
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              try {
                localStorage.removeItem(storageKey)
                localStorage.removeItem(storageKey + '.library')
              } finally {
                location.reload()
              }
            }}
          >
            恢复示例
          </Button>
        </>
      }
    >
      将清除本浏览器里新建的演示项目、换样记录和模拟设置。不会修改电脑上的原始素材。
    </Modal>
  )
}
