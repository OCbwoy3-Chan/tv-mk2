import {useEffect, useRef, useState} from 'react'
import {
  type LayoutChangeEvent,
  type StyleProp,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native'
import {type Tile} from '@dasl/tile-loader'
import {useLingui} from '@lingui/react/macro'
import {useQueryClient} from '@tanstack/react-query'

import {logger} from '#/logger'
import {atoms as a} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import * as Toast from '#/components/Toast'
import {type app} from '#/lexicons'
import {useTileAuthor} from '../../author'
import {useTilePageFocused} from '../../focus'
import {getTileMothership} from '../../mothership'
import {fetchTilesPaused, useTilesPolicy} from '../../policy'
import {type TileRef} from '../../record'
import {tileHeight, tileLimits, type TileSizing} from '../../sizing'
import {useTileWarning} from '../../warning'
import {TileCard} from '../TileCard'
import {TileFrame} from '../TileFrame'

type Status = 'card' | 'loading' | 'active'

/**
 * How far the embed sits in from the edges of the post it belongs to: the
 * avatar column on the left, the post's padding on both sides. A running
 * tile is given the whole post, so these are what it has to cancel out.
 *
 * `top` is how far the tile has to move down first: what is beside the embed
 * in the space it spreads into (the author's avatar, when the post's text is
 * short or missing) reaches that far below the embed's top edge, and the
 * tile goes under it, not over it.
 */
type Inset = {left: number; right: number; top: number}

/*
 * The posts a running tile may spread across, by the test ids upstream puts
 * on them: a feed item, and a thread post (the anchor included).
 */
const POST_SELECTOR =
  '[data-testid^="feedItem-by-"], [data-testid^="postThreadItem-by-"]'

/* The avatars a post shows, by the test ids upstream puts on them. */
const AVATAR_SELECTOR =
  '[data-testid="userAvatarImage"], [data-testid="userAvatarFallback"]'

/**
 * Measures where the embed sits inside its post. Undefined when it is not
 * in one (a DM, a preview), or already fills it; the tile then keeps its
 * column. On the web a View's ref is its DOM element.
 */
function measureInset(node: unknown): Inset | undefined {
  const el = node as HTMLElement | null
  if (!el || typeof el.closest !== 'function') return undefined
  const post = el.closest(POST_SELECTOR)
  if (!post) return undefined
  const own = el.getBoundingClientRect()
  const outer = post.getBoundingClientRect()
  const left = Math.round(own.left - outer.left)
  const right = Math.round(outer.right - own.right)
  if (left < 0 || right < 0 || left + right === 0) return undefined
  /*
   * An avatar of the post's that is beside the embed, wholly in the margin
   * it is about to take, and that reaches below its top edge.
   */
  let top = 0
  for (const avatar of post.querySelectorAll(AVATAR_SELECTOR)) {
    if (el.contains(avatar)) continue
    const box = avatar.getBoundingClientRect()
    const beside = box.right <= own.left || box.left >= own.right
    if (!beside || box.bottom <= own.top || box.top >= own.bottom) continue
    top = Math.max(top, Math.ceil(box.bottom - own.top))
  }
  return {left, right, top}
}

/**
 * A tile post's embed: the link card until it is clicked, then the tile
 * itself, running in its sandboxed frame where the screenshot was. The card
 * never follows its link; in the app the post is where the tile plays.
 *
 * The first click on a device asks whether to play at all (`warning.tsx`).
 * The card shows whether the tile's author is verified, but any tile plays on
 * a click; only autoplay is for verified authors.
 *
 * A running tile spreads to the edges of its post (`fullWidth`): the card's
 * margins inside the post are measured when it is opened and cancelled out,
 * so the frame runs flush from edge to edge and its height follows the
 * manifest's sizing at that width. Where the author's avatar is beside the
 * card, the tile first moves down to clear it.
 *
 * As it runs, a tile can ask for another height over the size protocol
 * (https://dasl.ing/tp-size.html), and one whose manifest declares `fit`
 * follows its content. It gets what it asks for within mu's limits: the
 * width is the column's and nothing else, and the height stops where the
 * post's chrome above and below the tile would leave the screen.
 *
 * Shown as the post itself rather than as a feed item (`autoplay`), the tile
 * loads straight away, with no card to click, if its author is verified and
 * this device has been told what a tile is (`warning.tsx`); otherwise it waits
 * for a click like any other.
 */
export function TileEmbed({
  link,
  tile,
  onOpen,
  style,
  preview = false,
  fullWidth = false,
  autoplay = false,
}: {
  link: app.bsky.embed.external.ViewExternal
  tile: TileRef
  onOpen?: () => void
  style?: StyleProp<ViewStyle>
  /** Composer preview: not interactive. */
  preview?: boolean
  /** Whether a running tile may spread to the edges of the post it is in. */
  fullWidth?: boolean
  /** Load the tile on mount instead of waiting for a click. */
  autoplay?: boolean
}) {
  const {t: l} = useLingui()
  const queryClient = useQueryClient()
  const author = useTileAuthor(tile)
  const policy = useTilesPolicy()
  const focused = useTilePageFocused()
  const canPlay = focused && policy.enabled
  const pendingLoad = useRef<AbortController | null>(null)
  const {acknowledged, confirm, prompt} = useTileWarning()
  const [status, setStatus] = useState<Status>('card')
  const [width, setWidth] = useState(0)
  const [sizing, setSizing] = useState<TileSizing | undefined>()
  // The height the running tile last asked for, over the size protocol.
  const [asked, setAsked] = useState<number | undefined>()
  const [inset, setInset] = useState<Inset | undefined>()
  const rootRef = useRef<React.ComponentRef<typeof View>>(null)
  // The loaded tile, while it runs: `TileFrame` puts it in the page.
  const [loaded, setLoaded] = useState<Tile | null>(null)
  const title = link.title || l`Dazzle`
  const {height: viewportHeight} = useWindowDimensions()
  const limits = tileLimits(width, viewportHeight)
  const height = tileHeight(sizing, width, asked, limits)

  const onLayout = (e: LayoutChangeEvent) => {
    setWidth(e.nativeEvent.layout.width)
  }

  const activate = async () => {
    if (!canPlay || preview || status === 'active' || pendingLoad.current) return
    const load = new AbortController()
    pendingLoad.current = load
    setStatus('loading')
    try {
      const paused = await fetchTilesPaused(queryClient)
      if (load.signal.aborted) return
      if (paused) {
        Toast.show(l`Dazzles are paused right now.`, {type: 'warning'})
        setStatus('card')
        return
      }
      onOpen?.()
      const started = await getTileMothership().loadTile(tile.uri)
      if (load.signal.aborted) {
        if (started) void started.close()
        return
      }
      if (!started) throw new Error(`No loader matched ${tile.uri}`)
      setLoaded(started)
      setSizing(started.manifest.sizing)
      setInset(fullWidth ? measureInset(rootRef.current) : undefined)
      setStatus('active')
    } catch (e) {
      if (load.signal.aborted) return
      logger.warn('tiles: could not load tile', {
        safeMessage: e,
        uri: tile.uri,
      })
      Toast.show(l`Could not load this Dazzle.`, {type: 'error'})
      setStatus('card')
    } finally {
      if (pendingLoad.current === load) pendingLoad.current = null
    }
  }

  /*
   * Autoplay and warning callbacks use the current focus and policy.
   */
  const activateRef = useRef(activate)
  useEffect(() => {
    activateRef.current = activate
  })
  const autoplayedRef = useRef(false)
  /*
   * Only a tile by a verified author autoplays, and only on a device that
   * has been told what a tile is. Anything else waits for a click.
   */
  const mayAutoplay = acknowledged && author?.trusted === true
  useEffect(() => {
    if (
      !autoplay ||
      preview ||
      !canPlay ||
      !mayAutoplay ||
      autoplayedRef.current
    ) {
      return
    }
    autoplayedRef.current = true
    void activateRef.current()
  }, [autoplay, preview, canPlay, mayAutoplay])

  // Stopped: back to the card. Removing the frame tears the tile down.
  const deactivate = () => {
    setLoaded(null)
    setSizing(undefined)
    setAsked(undefined)
    setInset(undefined)
    setStatus('card')
  }

  useEffect(() => {
    if (canPlay) {
      return () => {
        pendingLoad.current?.abort()
        pendingLoad.current = null
      }
    }
    setLoaded(null)
    setInset(undefined)
    setStatus('card')
    setSizing(undefined)
    setAsked(undefined)
  }, [canPlay])

  if (canPlay && status === 'active' && loaded) {
    const spread = inset && {
      marginLeft: -inset.left,
      marginRight: -inset.right,
      marginTop: inset.top,
    }
    return (
      <View
        ref={rootRef}
        style={[spread ? spread : a.w_full]}
        onLayout={onLayout}>
        <TileCard
          link={link}
          author={author}
          style={style}
          flush={!!spread}
          media={
            <TileFrame
              tile={loaded}
              title={title}
              height={height}
              limits={limits}
              onAsk={setAsked}
            />
          }
          action={
            <Button
              label={l`Stop this Dazzle`}
              size="tiny"
              color="secondary"
              onPress={deactivate}>
              <ButtonText>{l`Stop`}</ButtonText>
            </Button>
          }
        />
      </View>
    )
  }

  return (
    <View ref={rootRef} style={[a.w_full]} onLayout={onLayout}>
      <Button
        label={l`Play ${title}`}
        onPress={() => confirm(() => void activateRef.current())}
        style={[a.rounded_md]}>
        {({hovered, pressed}) => (
          <TileCard
            link={link}
            author={author}
            hovered={hovered}
            pressed={pressed}
            loading={status === 'loading'}
            paused={policy.enabled ? undefined : policy}
            style={style}
          />
        )}
      </Button>
      {prompt}
    </View>
  )
}
