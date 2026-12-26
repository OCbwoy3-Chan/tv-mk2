import {Keyboard} from 'react-native'
import {useLingui} from '@lingui/react/macro'

import {isBskyPostUrl, postUriToRelativePath} from '#/lib/strings/url-helpers'
import {useComposerControls} from '#/state/shell/composer'
import {atoms as a} from '#/alf'
import {Link} from '#/components/Link'

export function OriginalPostLink({
  uri,
  kind,
  children,
}: {
  children: React.ReactElement
  uri: string
  kind: 'reply' | 'quote'
}) {
  const {t: l} = useLingui()
  const {minimizeComposer} = useComposerControls()
  const href = isBskyPostUrl(uri) ? uri : postUriToRelativePath(uri)
  if (!href) return children

  return (
    <Link
      testID={
        kind === 'reply' ? 'composerViewReplyParent' : 'composerViewQuote'
      }
      to={href}
      label={
        kind === 'reply'
          ? l`View the post you’re replying to`
          : l`View the quoted post`
      }
      accessibilityHint={l`Minimizes the composer and opens the post`}
      style={kind === 'quote' ? [a.flex_col, a.align_stretch] : a.self_start}
      hoverStyle={{opacity: 0.85}}
      onPress={() => {
        Keyboard.dismiss()
        minimizeComposer()
      }}>
      {children}
    </Link>
  )
}
