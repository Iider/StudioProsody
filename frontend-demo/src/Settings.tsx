import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Slider, Tabs } from 'radix-ui'
import {
  AudioLines,
  BookOpenText,
  Check,
  CircleAlert,
  CircleCheck,
  FileText,
  KeyRound,
  Monitor,
  Pause,
  Play,
  PlugZap,
  RotateCcw,
  Server,
  ShieldCheck,
} from 'lucide-react'
import { Button } from './OrcaButton'
import { SelectField } from './Controls'
import './settings.css'

export type ModelSettings = {
  mode: 'basic' | 'local' | 'remote'
  model: string
  endpoint: string
  engine: 'local' | 'remote'
  enginePath: string
  voice: string
  strength: number
}

interface SettingsProps {
  section?: 'reading' | 'voice'
  settings: ModelSettings
  onSave: (value: ModelSettings) => void
  voices: string[]
  onPreview: (id: string, text: string, rate?: number, voice?: string) => void
  playingId: string | null
  notify: (message: string) => void
}

const modes = [
  { key: 'basic', title: '基础模式', icon: FileText },
  { key: 'local', title: '本机模型', icon: Monitor },
  { key: 'remote', title: '自定义接口', icon: Server },
] as const
const engines = [
  { key: 'local', title: '本机运行', icon: Monitor },
  { key: 'remote', title: '远程服务', icon: Server },
] as const
const modelChoices = ['Qwen3-8B', 'Qwen3-14B', 'DeepSeek-V3']
const demoSentence = '你觉得这可能吗？让我们从一个小故事说起。'
const previewId = 'settings-voice-preview'

function addresses(settings: ModelSettings) {
  return {
    reading: {
      local: settings.mode === 'local' ? settings.endpoint : 'http://localhost:11434/v1',
      remote: settings.mode === 'remote' ? settings.endpoint : 'https://api.example.com/v1',
    },
    voice: {
      local: settings.engine === 'local' ? settings.enginePath : './models/IndexTTS-2.5',
      remote: settings.engine === 'remote' ? settings.enginePath : 'https://tts.example.com',
    },
  }
}

function validAddress(address: string) {
  try {
    const url = new URL(address)
    return (
      ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash
    )
  } catch {
    return false
  }
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="conf-row">
      <div className="conf-label">{label}</div>
      <div className="conf-controls">
        {children}
        {hint && <p>{hint}</p>}
      </div>
    </div>
  )
}

export default function Settings({
  settings,
  section,
  onSave,
  voices,
  onPreview,
  playingId,
  notify,
}: SettingsProps) {
  const [tab, setTab] = useState<string>(section ?? 'reading')
  useEffect(() => {
    if (section) setTab(section)
  }, [section])
  const [draft, setDraft] = useState(settings)
  const paths = useRef(addresses(settings))
  const [readingTest, setReadingTest] = useState(false)
  const [voiceTest, setVoiceTest] = useState(false)
  const [manualModel, setManualModel] = useState(!modelChoices.includes(settings.model))
  const playing = playingId === previewId
  const basic = draft.mode === 'basic'
  const remote = draft.engine === 'remote'
  const badEndpoint = !basic && !validAddress(draft.endpoint)
  const badModel = !basic && !draft.model.trim()
  const readingError = badEndpoint || badModel
  const voiceError = !draft.enginePath.trim() || (remote && !validAddress(draft.enginePath))
  const dirty = (Object.keys(draft) as (keyof ModelSettings)[]).some((key) => draft[key] !== settings[key])
  const apply = (change: Partial<ModelSettings>) => {
    if ('mode' in change || 'model' in change || 'endpoint' in change) setReadingTest(false)
    else setVoiceTest(false)
    setDraft((current) => ({ ...current, ...change }))
  }
  function reset() {
    if (playing) togglePreview()
    paths.current = addresses(settings)
    setDraft(settings)
    setManualModel(!modelChoices.includes(settings.model))
    setReadingTest(false)
    setVoiceTest(false)
  }

  function save() {
    const next = {
      ...draft,
      endpoint: basic ? settings.endpoint : draft.endpoint.trim(),
      model: basic ? settings.model : draft.model.trim(),
      enginePath: draft.enginePath.trim(),
    }
    paths.current = addresses(next)
    setDraft(next)
    onSave(next)
  }
  const otherError = tab === 'reading' ? voiceError : readingError
  const togglePreview = () => onPreview(previewId, demoSentence, 1, draft.voice)

  return (
    <Tabs.Root className="conf-page" value={tab} onValueChange={setTab}>
      <div className="conf-bar">
        <Tabs.List className="conf-tabs" aria-label="模型设置">
          <Tabs.Trigger value="reading">
            <BookOpenText size={15} />
            稿件理解
            {readingError && <CircleAlert size={14} className="conf-error" aria-label="请检查配置" />}
          </Tabs.Trigger>
          <Tabs.Trigger value="voice">
            <AudioLines size={15} />
            语音生成
            {voiceError && <CircleAlert size={14} className="conf-error" aria-label="请检查配置" />}
          </Tabs.Trigger>
        </Tabs.List>
        <div className="conf-actions">
          {dirty && (
            <span role="status" className="conf-pending">
              有未保存的修改
            </span>
          )}
          {dirty && (
            <Button size="sm" variant="ghost" onClick={reset}>
              <RotateCcw />
              取消修改
            </Button>
          )}
          <Button size="sm" disabled={!dirty || readingError || voiceError} onClick={save}>
            <Check />
            {dirty ? '保存设置' : '已保存'}
          </Button>
        </div>
      </div>
      {otherError && (
        <button
          type="button"
          className="conf-warning"
          onClick={() => setTab(tab === 'reading' ? 'voice' : 'reading')}
        >
          <CircleAlert size={14} />
          {tab === 'reading' ? '语音生成' : '稿件理解'}设置有误，点击检查
        </button>
      )}
      <div className="conf-scroll" key={tab}>
        <Tabs.Content value="reading" className="conf-form">
          <h2>读法分析</h2>
          <p>分析句子的表达意图，为语气匹配提供参考。保留稿件原文。</p>
          <Row label="分析方式" hint={basic ? '根据标点和句式给出建议，无需配置大模型。' : undefined}>
            <div className="conf-segment" role="group" aria-label="分析方式">
              {modes.map(({ key, title, icon: Icon }) => (
                <Button
                  key={key}
                  size="sm"
                  variant="ghost"
                  aria-pressed={draft.mode === key}
                  onClick={() => {
                    if (key === draft.mode) return
                    if (draft.mode !== 'basic') paths.current.reading[draft.mode] = draft.endpoint
                    apply({
                      mode: key,
                      endpoint: key === 'basic' ? settings.endpoint : paths.current.reading[key],
                    })
                  }}
                >
                  <Icon />
                  {title}
                </Button>
              ))}
            </div>
          </Row>
          {!basic && (
            <>
              <Row
                label="接口地址"
                hint={
                  draft.mode === 'remote'
                    ? '远程分析会发送当前句及必要的前后文。'
                    : '本机分析，稿件留在电脑上。'
                }
              >
                <input
                  className="oc-input"
                  aria-label="接口地址"
                  autoComplete="off"
                  spellCheck={false}
                  aria-invalid={badEndpoint}
                  value={draft.endpoint}
                  onChange={(e) => apply({ endpoint: e.target.value })}
                />
                {badEndpoint && (
                  <p className="conf-error" role="alert">
                    请填写完整的 HTTP 或 HTTPS 地址，不要附带密钥或查询参数。
                  </p>
                )}
              </Row>
              {draft.mode === 'remote' && (
                <Row label="API 密钥">
                  <div className="conf-key">
                    <KeyRound size={14} />
                    •••• ••••<span>仅占位，不可输入</span>
                  </div>
                </Row>
              )}
              <Row label="默认模型">
                <SelectField
                  label="默认模型"
                  options={[...modelChoices, '手动填写']}
                  value={manualModel ? '手动填写' : draft.model}
                  onChange={(model) => {
                    setManualModel(model === '手动填写')
                    if (model !== '手动填写') apply({ model })
                  }}
                />
                {manualModel && (
                  <input
                    className="oc-input"
                    aria-label="模型 ID"
                    placeholder="模型 ID"
                    aria-invalid={badModel}
                    value={draft.model}
                    onChange={(e) => apply({ model: e.target.value })}
                  />
                )}
                {badModel && (
                  <p className="conf-error" role="alert">
                    请填写模型 ID。
                  </p>
                )}
              </Row>
            </>
          )}
          <Row label="读法示例">
            <blockquote>{demoSentence}</blockquote>
            <p>
              {basic
                ? '疑问句，句末稍停。基础模式可能无法区分反问和设问。'
                : '设问后接讲解，语气自然，稍停后继续讲述。'}
            </p>
            <div className="conf-test">
              <Button
                variant="outline"
                size="sm"
                disabled={readingError}
                onClick={() => {
                  setReadingTest(true)
                  notify(basic ? '基础模式可用，已模拟分析示例句' : '模拟连接成功，已生成示例读法')
                }}
              >
                <PlugZap />
                {basic ? '测试示例句' : '测试连接'}
              </Button>
              {readingTest && (
                <span role="status">
                  <CircleCheck size={14} />
                  {basic ? '疑问 · 句末稍停' : '模拟通过 · 设问后接讲解'}
                </span>
              )}
            </div>
          </Row>
        </Tabs.Content>
        <Tabs.Content value="voice" className="conf-form">
          <h2>IndexTTS 2.5</h2>
          <p>新项目使用这里的默认音色，切换语气库时保持不变。</p>
          <Row label="运行位置">
            <div className="conf-segment" role="group" aria-label="语音模型运行位置">
              {engines.map(({ key, title, icon: Icon }) => (
                <Button
                  key={key}
                  size="sm"
                  variant="ghost"
                  aria-pressed={draft.engine === key}
                  onClick={() => {
                    if (key === draft.engine) return
                    paths.current.voice[draft.engine] = draft.enginePath
                    apply({ engine: key, enginePath: paths.current.voice[key] })
                  }}
                >
                  <Icon />
                  {title}
                </Button>
              ))}
            </div>
          </Row>
          <Row
            label={remote ? '服务地址' : '本机引擎目录'}
            hint={remote ? '远程生成需要本句文字、音色和语气参考。' : '使用本机引擎，无需额外部署服务器。'}
          >
            <input
              className="oc-input"
              aria-label={remote ? '服务地址' : '本机引擎目录'}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={voiceError}
              value={draft.enginePath}
              onChange={(e) => apply({ enginePath: e.target.value })}
            />
            {voiceError && (
              <p className="conf-error" role="alert">
                {remote ? '请填写不含密钥或查询参数的完整服务地址。' : '请填写引擎目录。'}
              </p>
            )}
          </Row>
          <Row label="默认音色">
            <div className="conf-voice">
              <SelectField
                label="默认音色"
                options={voices}
                value={draft.voice}
                onChange={(voice) => {
                  if (playing) togglePreview()
                  apply({ voice })
                }}
              />
              <Button variant="outline" size="sm" onClick={togglePreview}>
                {playing ? <Pause /> : <Play />}
                {playing ? '停止' : '试音'}
              </Button>
            </div>
          </Row>
          <Row label="语气强度">
            <div className="conf-strength">
              <Slider.Root
                min={0}
                max={100}
                step={1}
                value={[Math.round(draft.strength * 100)]}
                onValueChange={([n]) => apply({ strength: n / 100 })}
              >
                <Slider.Track>
                  <Slider.Range />
                </Slider.Track>
                <Slider.Thumb aria-label="语气强度" aria-valuetext={draft.strength.toFixed(2)} />
              </Slider.Root>
              <output>{draft.strength.toFixed(2)}</output>
            </div>
            <div className="conf-ends">
              <span>平缓</span>
              <span>鲜明</span>
            </div>
          </Row>
          <Row label="引擎状态">
            <div className="conf-test">
              <Button
                variant="outline"
                size="sm"
                disabled={voiceError}
                onClick={() => {
                  setVoiceTest(true)
                  notify(remote ? '远程服务模拟连接成功' : '本机引擎模拟检查通过')
                }}
              >
                <PlugZap />
                {remote ? '测试连接' : '检查引擎'}
              </Button>
              {voiceTest && (
                <span role="status">
                  <CircleCheck size={14} />
                  模拟通过 · 可以试音
                </span>
              )}
            </div>
          </Row>
        </Tabs.Content>
        <p className="conf-note">
          <ShieldCheck size={15} />
          仅供演示，不连接真实服务，不读取密钥。请勿填写真实凭据。
        </p>
      </div>
    </Tabs.Root>
  )
}
