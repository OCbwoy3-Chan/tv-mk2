import {useEffect, useRef} from 'react'
import {useLingui} from '@lingui/react/macro'

import {dragPosition, HOLD_MS, type ImageDragProps} from './shared'

export function ImageDrag({
  drag,
  index,
  count,
  step,
  onMove,
  onPress,
}: ImageDragProps) {
  const {t: l} = useLingui()
  const button = useRef<HTMLButtonElement>(null)
  const start = useRef<{
    id: number
    x: number
    y: number
    touch: boolean
  } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const suppressClick = useRef(false)
  const enabled = count > 1

  const cancel = () => {
    clearTimeout(timer.current)
    start.current = null
    if (drag.get()?.from === index) drag.set(null)
  }

  useEffect(() => {
    const node = button.current!
    // Allow ordinary scrolling until the long press has activated.
    const onTouchMove = (e: TouchEvent) => {
      if (drag.get()?.from === index && e.cancelable) e.preventDefault()
    }
    node.addEventListener('touchmove', onTouchMove, {passive: false})
    return () => {
      node.removeEventListener('touchmove', onTouchMove)
      clearTimeout(timer.current)
      if (drag.get()?.from === index) drag.set(null)
    }
  }, [drag, index])

  return (
    <button
      type="button"
      ref={button}
      data-testid="composerImageDrag"
      aria-label={l`Add alt text`}
      title={
        enabled ? l`Drag or use the arrow keys to reorder images` : undefined
      }
      style={{
        position: 'absolute',
        inset: 0,
        padding: 0,
        border: 0,
        background: 'transparent',
        cursor: enabled ? 'grab' : 'pointer',
        userSelect: 'none',
        WebkitTouchCallout: 'none',
      }}
      onPointerDown={e => {
        if (!e.isPrimary || e.button !== 0) return
        suppressClick.current = false
        if (!enabled) return
        const touch = e.pointerType === 'touch'
        start.current = {id: e.pointerId, x: e.clientX, y: e.clientY, touch}
        e.currentTarget.setPointerCapture(e.pointerId)
        if (touch) {
          timer.current = setTimeout(() => {
            suppressClick.current = true
            drag.set(dragPosition(index, count, step, 0, 0))
          }, HOLD_MS)
        }
      }}
      onPointerMove={e => {
        const origin = start.current
        if (!origin || e.pointerId !== origin.id) return
        const x = e.clientX - origin.x
        const y = e.clientY - origin.y
        if (!suppressClick.current) {
          if (Math.hypot(x, y) < 6) return
          suppressClick.current = true
          if (origin.touch) return cancel()
        }
        drag.set(dragPosition(index, count, step, x, y))
      }}
      onPointerUp={e => {
        if (start.current?.id !== e.pointerId) return
        const current = drag.get()
        cancel()
        if (current && current.to !== index) onMove(current.to)
      }}
      onLostPointerCapture={cancel}
      onPointerCancel={cancel}
      onClick={e => {
        if (!suppressClick.current || e.detail === 0) onPress()
      }}
      onKeyDown={e => {
        if (e.key === 'Escape' && start.current) {
          e.stopPropagation()
          cancel()
        }
        if (!enabled || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return
        e.preventDefault()
        e.stopPropagation()
        onMove(index + (e.key === 'ArrowLeft' ? -1 : 1))
      }}
    />
  )
}
