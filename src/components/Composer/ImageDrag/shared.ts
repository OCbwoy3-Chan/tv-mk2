import {useLayoutEffect, useRef} from 'react'
import {
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'

import {type ComposerImage} from '#/state/gallery'
import {IS_NATIVE} from '#/env'

export const MAX_COLUMNS = 4
export const HOLD_MS = 250
export type Drag = {from: number; to: number; x: number; y: number}
export type ImageDragProps = {
  drag: SharedValue<Drag | null>
  index: number
  layoutIndex: number
  slots: SharedValue<number[]>
  count: number
  /** Tile side plus the gap between neighboring tiles. */
  step: number
  onMove: (to: number) => void
  onPress: () => void
}

/**
 * On native, keep each image in a stable layout cell. Moving the views in
 * React would apply the new layout a frame or more after the UI-thread drop.
 * Web keeps DOM order for keyboard navigation.
 */
export function useImageLayout(images: ComposerImage[]) {
  const tiles = images.map((image, index) => ({image, index}))
  if (IS_NATIVE) {
    tiles.sort((a, b) => a.image.source.id.localeCompare(b.image.source.id))
  }
  const positions = tiles.map(tile => tile.index)
  const slots = useSharedValue(positions)
  const drag = useSharedValue<Drag | null>(null)
  // Only a change in order should replace a drop awaiting its React commit.
  const order = positions.join(',')
  const lastOrder = useRef(order)
  useLayoutEffect(() => {
    if (lastOrder.current !== order) {
      lastOrder.current = order
      slots.set(positions)
    }
  }, [order, positions, slots])
  return {tiles, slots, drag}
}

/** Destination of a tile when the dragged image is inserted at `to`. */
export function dropSlot(index: number, {from, to}: Drag) {
  'worklet'
  if (from === index) return to
  if (from < index && index <= to) return index - 1
  if (to <= index && index < from) return index + 1
  return index
}

/** Follow the tile center, snapping empty cells in the last row to the end. */
export function dragPosition(
  from: number,
  count: number,
  step: number,
  x: number,
  y: number,
): Drag {
  'worklet'
  const columns = Math.min(count, MAX_COLUMNS)
  const column = (from % columns) + Math.round(x / step)
  const row = Math.floor(from / columns) + Math.round(y / step)
  const slot =
    Math.max(0, row) * columns + Math.max(0, Math.min(columns - 1, column))
  return {from, to: Math.min(count - 1, slot), x, y}
}

export function useImageDragStyle({
  drag,
  layoutIndex,
  slots,
  step,
}: Pick<ImageDragProps, 'drag' | 'layoutIndex' | 'slots' | 'step'>) {
  return useAnimatedStyle(() => {
    const current = drag.get()
    const index = slots.get()[layoutIndex] ?? layoutIndex
    const active = current?.from === index
    const slot = current && !active ? dropSlot(index, current) : index
    const dx = ((slot % MAX_COLUMNS) - (layoutIndex % MAX_COLUMNS)) * step
    const dy =
      (Math.floor(slot / MAX_COLUMNS) - Math.floor(layoutIndex / MAX_COLUMNS)) *
      step
    return {
      zIndex: active ? 2 : 0,
      opacity: active ? 0.88 : 1,
      transform: [
        {
          translateX: active
            ? dx + current.x
            : current
              ? withTiming(dx, {duration: 140})
              : dx,
        },
        {
          translateY: active
            ? dy + current.y
            : current
              ? withTiming(dy, {duration: 140})
              : dy,
        },
        {scale: active ? 1.04 : 1},
      ],
    }
  })
}
