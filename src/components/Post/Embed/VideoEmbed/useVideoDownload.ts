import {isDid} from '@atproto/api'
import {useLingui} from '@lingui/react/macro'

import {getPostMediaDownloadName} from '#/lib/media/downloadFilename'
import {saveVideoToDevice} from '#/lib/media/saveVideoToDevice'
import {resolvePdsServiceUrl} from '#/state/queries/resolve-identity'
import * as Toast from '#/components/Toast'

export function useVideoDownload({
  did,
  cid,
  post,
}: {
  did: string | undefined
  post?: {uri: string; author: {handle: string}}
  cid: string | undefined
}) {
  const {t: l} = useLingui()

  if (!did || !isDid(did) || !cid) return undefined

  return () => {
    void (async () => {
      Toast.show(l({message: 'Downloading video...', context: 'toast'}))

      try {
        const pdsUrl = await resolvePdsServiceUrl(did)
        if (!pdsUrl) throw new Error('Video owner has no PDS endpoint')
        const uri = new URL('/xrpc/com.atproto.sync.getBlob', pdsUrl)
        uri.searchParams.set('did', did)
        uri.searchParams.set('cid', cid)
        const success = await saveVideoToDevice({
          uri: uri.toString(),
          downloadName: getPostMediaDownloadName(post),
        })

        Toast.show(
          success
            ? l({message: 'Video downloaded', context: 'toast'})
            : l({message: 'Failed to download video', context: 'toast'}),
          {type: success ? 'success' : 'error'},
        )
      } catch {
        Toast.show(l({message: 'Failed to download video', context: 'toast'}), {
          type: 'error',
        })
      }
    })()
  }
}
