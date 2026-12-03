import {useEffect, useRef, useState} from 'react'
import {
  type LayoutChangeEvent,
  type StyleProp,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native'
import {useSafeAreaInsets} from 'react-native-safe-area-context'
import {useLingui} from '@lingui/react/macro'
import {useQueryClient} from '@tanstack/react-query'

import {logger} from '#/logger'
import {atoms as a} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import * as Toast from '#/components/Toast'
import {type app} from '#/lexicons'
import {useTileAuthor} from '../../author'
import {TILES_AVAILABLE} from '../../availability'
import {useTilePageFocused} from '../../focus'
import {fetchTilesPaused, useTilesPolicy} from '../../policy'
import {type TileRef} from '../../record'
import {tileHeight, tileLimits, type TileSizing} from '../../sizing'
import {useOpenTileLink} from '../../useOpenTileLink'
import {useTilesWebOnlyAlert, useTileWarning} from '../../warning'
import {TileCard} from '../TileCard'
import {TilePlayer} from '../TilePlayer'

export function TileEmbed(
  props: React.ComponentProps<typeof PlayableTileEmbed>,
) {
  return TILES_AVAILABLE ? (
    <PlayableTileEmbed {...props} />
  ) : (
    <WebOnlyTileCard link={props.link} style={props.style} />
  )
}

function WebOnlyTileCard({
  link,
  style,
}: {
  link: app.bsky.embed.external.ViewExternal
  style?: StyleProp<ViewStyle>
}) {
  const {t: l} = useLingui()
  const showAlert = useTilesWebOnlyAlert()
  const title = link.title || l`Dazzle`
  return (
    <Button label={l`Open ${title}`} onPress={showAlert} style={[a.rounded_md]}>
      {({hovered, pressed}) => (
        <TileCard link={link} style={style} hovered={hovered} pressed={pressed} />
      )}
    </Button>
  )
}

/**
 * A tile post's embed on iOS and Android: the link card until it is tapped,
 * then the tile, running in a WebView on the hosted page where the
 * screenshot was. See `index.web.tsx` for the web, which runs the loader in
 * the page itself.
 *
 * The first tap on a device asks whether to play at all (`warning.tsx`). The
 * card shows whether the tile's author is verified, but any tile plays on a
 * tap; only autoplay is for verified authors.
 *
 * As it runs, a tile can ask for another height over the size protocol
 * (https://dasl.ing/tp-size.html), which the hosted page passes up; it gets
 * what it asks for within mu's limits, as on the web: the width is the
 * column's, and the height stops where the post's chrome above and below the
 * tile would leave the screen.
 */
function PlayableTileEmbed({
  link,
  tile,
  onOpen,
  style,
  preview = false,
  fullWidth: _fullWidth = false,
  autoplay = false,
}: {
  link: app.bsky.embed.external.ViewExternal
  tile: TileRef
  onOpen?: () => void
  style?: StyleProp<ViewStyle>
  /** Composer preview: not interactive. */
  preview?: boolean
  /**
   * Whether a running tile may spread to the edges of the post it is in.
   * The web embed does; here the tile keeps the column, since there is no
   * DOM to measure the post by.
   */
  fullWidth?: boolean
  /** Load the tile on mount instead of waiting for a tap. */
  autoplay?: boolean
}) {
  const {t: l} = useLingui()
  const openTileLink = useOpenTileLink()
  const queryClient = useQueryClient()
  const author = useTileAuthor(tile)
  const policy = useTilesPolicy()
  const focused = useTilePageFocused()
  const canPlay = focused && policy.enabled
  const pendingLoad = useRef<AbortController | null>(null)
  const {acknowledged, confirm, prompt} = useTileWarning()
  const [checking, setChecking] = useState(false)
  const [active, setActive] = useState(false)
  const [width, setWidth] = useState(0)
  const [sizing, setSizing] = useState<TileSizing | undefined>()
  // The height the running tile last asked for, over the size protocol.
  const [asked, setAsked] = useState<number | undefined>()
  const title = link.title || l`Dazzle`
  const {height: windowHeight} = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const limits = tileLimits(width, windowHeight - insets.top - insets.bottom)

  const onLayout = (e: LayoutChangeEvent) => {
    setWidth(e.nativeEvent.layout.width)
  }

  const activate = async () => {
    if (!canPlay || preview || active || pendingLoad.current) return
    const load = new AbortController()
    pendingLoad.current = load
    setChecking(true)
    try {
      const paused = await fetchTilesPaused(queryClient)
      if (load.signal.aborted) return
      if (paused) {
        Toast.show(l`Dazzles are paused right now.`, {type: 'warning'})
        return
      }
      onOpen?.()
      setActive(true)
    } finally {
      if (!load.signal.aborted) setChecking(false)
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
   * has been told what a tile is. Anything else waits for a tap.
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

  const deactivate = () => {
    setActive(false)
    setSizing(undefined)
    setAsked(undefined)
  }

  useEffect(() => {
    if (canPlay) {
      return () => {
        pendingLoad.current?.abort()
        pendingLoad.current = null
      }
    }
    setActive(false)
    setChecking(false)
    setSizing(undefined)
    setAsked(undefined)
  }, [canPlay])

  const onError = (message: string) => {
    logger.warn('tiles: could not load tile', {
      safeMessage: message,
      uri: tile.uri,
    })
    Toast.show(l`Could not load this Dazzle.`, {type: 'error'})
    deactivate()
  }

  if (canPlay && active) {
    return (
      <View style={[a.w_full]} onLayout={onLayout}>
        <TileCard
          link={link}
          author={author}
          style={style}
          media={
            <TilePlayer
              uri={tile.uri}
              height={tileHeight(sizing, width, asked, limits)}
              limits={limits}
              onSizing={setSizing}
              onSize={want => {
                if (want.height) setAsked(want.height)
              }}
              onLink={openTileLink}
              onError={onError}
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
    <View style={[a.w_full]} onLayout={onLayout}>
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
            loading={checking}
            paused={policy.enabled ? undefined : policy}
            style={style}
          />
        )}
      </Button>
      {prompt}
    </View>
  )
}
