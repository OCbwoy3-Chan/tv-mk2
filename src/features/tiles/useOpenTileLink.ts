import {useNavigation} from '@react-navigation/native'

import {
  useComposeIntent,
  useGroupChatJoinIntent,
} from '#/lib/hooks/useIntentHandler'
import {getNavigationActionFromPath} from '#/lib/routes/linking'
import {LINKING_PREFIXES} from '#/lib/routes/linking-prefixes'
import {getChatInviteCodeFromUrl} from '#/lib/strings/url-helpers'
import {useRequireAuth} from '#/state/session'
import {useGlobalDialogsControlContext} from '#/components/dialogs/Context'
import {router} from '#/routes'

export function useOpenTileLink() {
  const {linkWarningDialogControl} = useGlobalDialogsControlContext()
  const navigation = useNavigation()
  const composeIntent = useComposeIntent()
  const requireAuth = useRequireAuth()
  const joinChat = useGroupChatJoinIntent()

  return (href: string, activated: boolean) => {
    if (!activated) return false

    let url: URL
    try {
      url = new URL(href)
    } catch {
      return false
    }

    const isAppScheme = LINKING_PREFIXES.includes(`${url.protocol}//`)
    if (
      isAppScheme ||
      LINKING_PREFIXES.includes(`${url.protocol}//${url.host}`)
    ) {
      const pathname =
        isAppScheme && url.host ? `/${url.host}${url.pathname}` : url.pathname
      const path = (pathname.replace(/\/$/, '') || '/') + url.search

      if (pathname === '/intent/compose' || pathname === '/intent/compose/') {
        requireAuth(() =>
          composeIntent({
            text: url.searchParams.get('text'),
            atUri: url.searchParams.get('at-uri'),
            imageUrisStr: null,
            videoUri: null,
          }),
        )
        return
      }

      const inviteCode = getChatInviteCodeFromUrl(path)
      if (inviteCode) {
        joinChat(inviteCode, href)
        return
      }

      if (router.matchPath(path)[0] !== 'NotFound') {
        const action = getNavigationActionFromPath(path)
        if (action) {
          navigation.dispatch(action)
          return
        }
      }
    }

    linkWarningDialogControl.open({displayText: '', href})
  }
}
