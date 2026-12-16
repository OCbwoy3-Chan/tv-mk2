import {createContext, useContext, useEffect, useRef} from 'react'

import {useNonReactiveCallback} from '#/lib/hooks/useNonReactiveCallback'
import {type ThreadDraft} from '#/view/com/composer/state/composer'

/**
 * Keys for the media in a thread that's missing alt text, in thread order.
 * Media registers its alt text editor under the same keys.
 */
export function getMissingAltTextKeys(thread: ThreadDraft): string[] {
  const keys: string[] = []
  for (const post of thread.posts) {
    const media = post.embed.media
    if (media?.type === 'images' || media?.type === 'gallery') {
      for (const image of media.images) {
        if (!image.alt) keys.push(imageAltTextKey(image.source.id))
      }
    } else if (media?.type === 'gif' && !media.alt) {
      keys.push(gifAltTextKey(post.id))
    } else if (
      media?.type === 'video' &&
      media.video.status !== 'error' &&
      !media.video.altText
    ) {
      keys.push(videoAltTextKey(post.id))
    }
  }
  return keys
}

export const imageAltTextKey = (sourceId: string) => `image:${sourceId}`
export const gifAltTextKey = (postId: string) => `gif:${postId}`
export const videoAltTextKey = (postId: string) => `video:${postId}`

type Registry = Map<string, () => void>

const AltTextEditorsContext = createContext<Registry | null>(null)
AltTextEditorsContext.displayName = 'AltTextEditorsContext'

/**
 * Lets the composer open the alt text editor of any of its media, e.g. from
 * the missing alt text warning.
 */
export function useAltTextEditors() {
  const registry = useRef<Registry>(new Map())
  /** Opens the editor for the first of `keys` that has one. */
  const openFirst = useNonReactiveCallback((keys: string[]) => {
    for (const key of keys) {
      const open = registry.current.get(key)
      if (open) {
        open()
        return true
      }
    }
    return false
  })
  return {registry: registry.current, openFirst}
}

export const AltTextEditorsProvider = AltTextEditorsContext.Provider

/**
 * Registers how to open a piece of media's alt text editor, under `key`.
 */
export function useRegisterAltTextEditor(
  key: string | undefined,
  open: () => void,
) {
  const registry = useContext(AltTextEditorsContext)
  const openLatest = useNonReactiveCallback(open)
  useEffect(() => {
    if (!registry || !key) return
    registry.set(key, openLatest)
    return () => {
      if (registry.get(key) === openLatest) registry.delete(key)
    }
  }, [registry, key, openLatest])
}
