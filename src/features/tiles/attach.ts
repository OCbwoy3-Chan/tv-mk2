import {useCallback, useEffect, useRef} from 'react'
import {type UriString} from '@atproto/lex'
import {useLingui} from '@lingui/react/macro'
import {useQueryClient} from '@tanstack/react-query'

import {type PostAction} from '#/view/com/composer/state/composer'
import * as Toast from '#/components/Toast'
import {TILES_AVAILABLE} from './availability'
import {fetchTilesPaused} from './policy'

/**
 * Attaches a tile at-URI to a post draft as its link card, the way the
 * composer attaches a pasted one and the toolbar button a typed one. The card
 * is resolved by the composer's own preview, which shows the error if the
 * tile cannot be read. Resolves to whether the tile was attached.
 */
export function useAttachTile(
  dispatch: (action: PostAction) => void,
): (uri: string) => Promise<boolean> {
  const {t: l} = useLingui()
  const queryClient = useQueryClient()
  return useCallback(
    async (uri: string) => {
      if (!TILES_AVAILABLE) return false
      if (await fetchTilesPaused(queryClient)) {
        Toast.show(l`Minis are paused right now, so one can't be added.`, {
          type: 'error',
        })
        return false
      }
      dispatch({type: 'embed_add_uri', uri: uri as UriString})
      return true
    },
    [dispatch, queryClient, l],
  )
}

/**
 * Attaches the tile a composer was opened with (see `takeTileUri`), once,
 * through the same checks as a pasted one. Once only: if the author takes
 * the card off again, it stays off.
 */
export function useAttachInitialTile(
  uri: string | undefined,
  dispatch: (action: PostAction) => void,
): void {
  const attach = useAttachTile(dispatch)
  const done = useRef(false)
  useEffect(() => {
    if (!uri || done.current) return
    done.current = true
    void attach(uri)
  }, [uri, attach])
}
