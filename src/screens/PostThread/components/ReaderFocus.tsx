import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

import {useNonReactiveCallback} from '#/lib/hooks/useNonReactiveCallback'
import {type ThreadPostItem} from '#/screens/PostThread/reader'

/**
 * Where a post of the reader thread is on screen, in window coordinates.
 */
export type ReaderPartRange = {uri: string; top: number; bottom: number}

/**
 * Reports where a block's posts are on screen, asynchronously since native
 * measurement is.
 */
export type ReaderBlockMeasure = (
  callback: (ranges: ReaderPartRange[]) => void,
) => void

type ReaderFocusContextValue = {
  /** The post the floating bar acts on. */
  focusedUri: string | undefined
  /** Whether to mark the focused post, i.e. while the bar is shown. */
  showFocus: boolean
  /** Focuses a post because the user tapped it. */
  focusPart: (uri: string) => void
  /** Registers a block's measurement. Returns a function that unregisters. */
  register: (key: string, measure: ReaderBlockMeasure) => () => void
}

const ReaderFocusContext = createContext<ReaderFocusContextValue>({
  focusedUri: undefined,
  showFocus: false,
  focusPart: () => {},
  register: () => () => {},
})
ReaderFocusContext.displayName = 'ReaderFocusContext'

export const ReaderFocusProvider = ReaderFocusContext.Provider

export function useReaderFocus() {
  return useContext(ReaderFocusContext)
}

/**
 * How far the list has to scroll after a tap before the focus follows the
 * scroll position again.
 */
const TAP_PIN_DISTANCE = 48
/**
 * Scrolling this soon after focusing a post is taken as the app bringing it
 * into view, e.g. for keyboard navigation, rather than the user moving on.
 */
const FOCUS_SCROLL_GRACE_MS = 400
/** Scrolled this close to the top, the first post has focus. */
const TOP_THRESHOLD = 4

/**
 * Tracks which post of the reader thread has focus: the one under the reading
 * line as the list scrolls, or the one the user last tapped until they scroll
 * on a little.
 */
export function useReaderFocusController({
  parts,
  showFocus,
}: {
  parts: ThreadPostItem[]
  showFocus: boolean
}) {
  const [focusedUri, setFocusedUri] = useState<string>()
  const measures = useRef(new Map<string, ReaderBlockMeasure>())
  const scrollOffset = useRef(0)
  const pinnedAtOffset = useRef<number | null>(null)
  const pinnedAt = useRef(0)
  const requestId = useRef(0)

  // Falls back to the first post until something else is focused
  const effectiveFocusedUri =
    focusedUri && parts.some(part => part.uri === focusedUri)
      ? focusedUri
      : parts[0]?.uri

  const register = useCallback((key: string, measure: ReaderBlockMeasure) => {
    measures.current.set(key, measure)
    return () => {
      if (measures.current.get(key) === measure) {
        measures.current.delete(key)
      }
    }
  }, [])

  const focusPart = useCallback((uri: string) => {
    pinnedAtOffset.current = scrollOffset.current
    pinnedAt.current = Date.now()
    setFocusedUri(uri)
  }, [])

  /**
   * Call as the list scrolls. `readingLine` is the window y that counts as
   * where the user is reading, and `maxOffset` how far the list can scroll,
   * if known.
   */
  /*
   * Scroll events can come many times a frame, so the work for them, which
   * measures every block, runs at most once a frame, for the latest one
   */
  const frame = useRef<number | null>(null)
  const latestScroll = useRef<{
    offset: number
    getLines: () => {readingLine: number; maxOffset?: number}
  } | null>(null)

  /**
   * Call as the list scrolls. `getLines` returns the window y that counts as
   * where the user is reading, and how far the list can scroll, if known. It
   * runs only when needed, since finding those can be costly.
   */
  const onScroll = useNonReactiveCallback(
    (
      offset: number,
      getLines: () => {readingLine: number; maxOffset?: number},
    ) => {
      scrollOffset.current = offset
      latestScroll.current = {offset, getLines}
      if (frame.current !== null) return
      frame.current = requestAnimationFrame(() => {
        frame.current = null
        const latest = latestScroll.current
        if (latest) updateFocusForScroll(latest.offset, latest.getLines)
      })
    },
  )

  useEffect(() => {
    return () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current)
    }
  }, [])

  const updateFocusForScroll = useNonReactiveCallback(
    (
      offset: number,
      getLines: () => {readingLine: number; maxOffset?: number},
    ) => {
      if (offset <= TOP_THRESHOLD) {
        // Back at the top, reading starts over at the first post
        pinnedAtOffset.current = null
        const first = parts[0]?.uri
        if (first) setFocusedUri(first)
        return
      }
      if (pinnedAtOffset.current !== null) {
        if (Date.now() - pinnedAt.current < FOCUS_SCROLL_GRACE_MS) {
          pinnedAtOffset.current = offset
          return
        }
        if (Math.abs(offset - pinnedAtOffset.current) < TAP_PIN_DISTANCE) {
          return
        }
        pinnedAtOffset.current = null
      }

      const id = ++requestId.current
      const blocks = [...measures.current.values()]
      if (!blocks.length) return
      const {readingLine, maxOffset} = getLines()
      const ranges: ReaderPartRange[] = []
      let pending = blocks.length
      for (const measure of blocks) {
        measure(blockRanges => {
          if (id !== requestId.current) return
          ranges.push(...blockRanges)
          if (--pending > 0) return
          const uri = pickFocusedPart(ranges, {
            readingLine,
            offset,
            maxOffset,
          })
          if (uri) setFocusedUri(current => (current === uri ? current : uri))
        })
      }
    },
  )

  const value = useMemo<ReaderFocusContextValue>(
    () => ({
      focusedUri: effectiveFocusedUri,
      showFocus,
      focusPart,
      register,
    }),
    [effectiveFocusedUri, showFocus, focusPart, register],
  )

  return {value, onScroll}
}

/**
 * The least scrolling that focuses a short post at the very top or bottom of
 * the thread.
 */
const MIN_FOCUS_SCROLL = 48

/**
 * The post being read: the one under `readingLine` (a window y), or else the
 * nearest one to it.
 *
 * Short posts at the very top or bottom of the thread can't scroll under the
 * reading line, since the list stops scrolling first. Those posts are each
 * given `MIN_FOCUS_SCROLL` of the first or last stretch of scrolling instead,
 * in order. If the list can't scroll that far, its scrolling is shared out
 * between all the posts.
 */
export function pickFocusedPart(
  ranges: ReaderPartRange[],
  {
    readingLine,
    offset,
    maxOffset,
  }: {
    readingLine: number
    /** How far the list is scrolled. */
    offset: number
    /** How far the list can scroll, if known. */
    maxOffset?: number
  },
): string | undefined {
  const parts = ranges
    .filter(range => range.bottom > range.top)
    .sort((x, y) => x.top - y.top)
    .map(range => ({
      uri: range.uri,
      // The scroll offsets at which the post is under the reading line
      from: range.top + offset - readingLine,
      to: range.bottom + offset - readingLine,
    }))
  if (!parts.length) return

  /*
   * Posts at the top that would be under the reading line for less than
   * their share of the first scrolling, if at all
   */
  let early = 0
  while (
    early < parts.length &&
    parts[early].to < (early + 1) * MIN_FOCUS_SCROLL
  ) {
    early++
  }

  // Likewise at the bottom, counting back from the end of the scrolling
  let late = 0
  if (maxOffset !== undefined) {
    while (
      late < parts.length - early &&
      parts[parts.length - 1 - late].from >
        maxOffset - (late + 1) * MIN_FOCUS_SCROLL
    ) {
      late++
    }

    /*
     * When the list barely scrolls, there's no room for those turns, so
     * share what scrolling there is between all the posts, in order
     */
    if ((early + late) * MIN_FOCUS_SCROLL > maxOffset) {
      if (maxOffset <= 0) return parts[0].uri
      const index = Math.floor((offset / maxOffset) * parts.length)
      return parts[Math.max(0, Math.min(parts.length - 1, index))].uri
    }
  }

  if (offset < early * MIN_FOCUS_SCROLL) {
    return parts[Math.floor(offset / MIN_FOCUS_SCROLL)].uri
  }
  if (maxOffset !== undefined && late) {
    const lateStart = maxOffset - late * MIN_FOCUS_SCROLL
    if (offset > lateStart) {
      const index = Math.min(
        late - 1,
        Math.ceil((offset - lateStart) / MIN_FOCUS_SCROLL) - 1,
      )
      return parts[parts.length - late + index].uri
    }
  }

  let best = parts[0]
  let bestDistance = Infinity
  for (const part of parts) {
    const distance =
      offset < part.from
        ? part.from - offset
        : offset >= part.to
          ? offset - part.to
          : 0
    if (distance < bestDistance) {
      best = part
      bestDistance = distance
    }
  }
  return best.uri
}
