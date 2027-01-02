import { useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Checkbox, Dialog, Select } from 'radix-ui'
import { Check, ChevronDown, ChevronUp, X } from 'lucide-react'
import { Button } from './OrcaButton'
import './controls.css'

interface ModalProps {
  title: string
  description?: ReactNode
  close: () => void
  children: ReactNode
  actions: ReactNode
  wide?: boolean
}
export function Modal({ title, description, children, actions, close, wide }: ModalProps) {
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="oc-shade" />
        <Dialog.Content
          className={'oc-dialog' + (wide ? ' wide' : '')}
          {...(!description ? { 'aria-describedby': undefined } : {})}
        >
          <header>
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon-sm" aria-label="关闭">
                <X />
              </Button>
            </Dialog.Close>
          </header>
          <div className="oc-body">
            {description && <Dialog.Description>{description}</Dialog.Description>}
            {children}
          </div>
          <footer>{actions}</footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

interface SelectProps {
  label: string
  options: readonly string[]
  value: string
  onChange: (value: string) => void
}
export function SelectField({ label, options, value, onChange }: SelectProps) {
  return (
    <Select.Root value={value} onValueChange={onChange}>
      <Select.Trigger className="oc-input oc-select" aria-label={label}>
        <Select.Value />
        <Select.Icon asChild>
          <ChevronDown size={15} />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content position="popper" sideOffset={5} collisionPadding={9} className="oc-options">
          <Select.ScrollUpButton>
            <ChevronUp size={15} />
          </Select.ScrollUpButton>
          <Select.Viewport>
            {options.map((option) => (
              <Select.Item key={option} value={option} className="oc-option">
                <Select.ItemText>{option}</Select.ItemText>
                <Select.ItemIndicator>
                  <Check size={15} />
                </Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
          <Select.ScrollDownButton>
            <ChevronDown size={15} />
          </Select.ScrollDownButton>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  )
}

export function Tick({
  checked,
  onChange,
  children,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  children: ReactNode
}) {
  const id = useId()
  return (
    <label className="oc-tick" htmlFor={id}>
      <Checkbox.Root id={id} checked={checked} onCheckedChange={(next) => onChange(next === true)}>
        <Checkbox.Indicator>
          <Check size={13} strokeWidth={2.5} />
        </Checkbox.Indicator>
      </Checkbox.Root>
      <span>{children}</span>
    </label>
  )
}

// Both inspectors use the same width limits, drag handles and keyboard steps.
export function useInspector(label: string) {
  const split = useRef<HTMLDivElement>(null)
  const [width, resize] = useState(344)
  function setWidth(next: number) {
    resize(Math.min(500, Math.max(288, next)))
  }

  const style = { '--oc-width': width + 'px' } as CSSProperties
  const divider = (
    <div
      className="oc-divider"
      role="separator"
      aria-orientation="vertical"
      tabIndex={0}
      aria-label={label + '面板宽度'}
      aria-valuemin={288}
      aria-valuemax={500}
      aria-valuenow={width}
      title="拖动调整宽度，双击复原"
      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId) && split.current)
          setWidth(split.current.getBoundingClientRect().right - e.clientX)
      }}
      onDoubleClick={() => resize(344)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          setWidth(width + (e.key === 'ArrowLeft' ? 12 : -12))
        }
      }}
    />
  )
  return { split, style, divider }
}
