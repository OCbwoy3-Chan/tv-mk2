import {View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'

import {getAuthorPrimaryName} from '#/lib/strings/display-names'
import {useHideDisplayNames} from '#/state/preferences/hide-display-names'
import {usePostQuery} from '#/state/queries/post'
import {type ComposerOptsPostRef} from '#/state/shell/composer'
import {UserAvatar} from '#/view/com/util/UserAvatar'
import {atoms as a, useTheme} from '#/alf'
import {ArrowRight_Stroke2_Corner0_Rounded as ArrowRightIcon} from '#/components/icons/Arrow'
import * as Prompt from '#/components/Prompt'
import {Text} from '#/components/Typography'
import {type app} from '#/lexicons'

/** What a post replies to or quotes, as far as the prompt shows it. */
export type ComposerTargetSummary = {
  replyTo?: ComposerOptsPostRef
  quote?: app.bsky.feed.defs.PostView
  quoteUri?: string
}

/**
 * Asks before a minimized post moves to what the composer was opened for,
 * e.g. replying to another post, showing what it's for now and what it would
 * be for instead. For anything else, offers to save it and start a new post.
 */
export function MinimizedComposerPrompt({
  control,
  kind,
  canMove,
  before,
  after,
  preview,
  canSaveDraft,
  onClose,
  onMove,
  onSaveAndStartNew,
  onDiscardAndStartNew,
}: {
  control: Prompt.PromptControlProps
  /** What the composer was opened for. */
  kind: 'reply' | 'quote' | 'other'
  /** Whether the minimized post can become this reply or quote instead. */
  canMove: boolean
  /** What the minimized post replies to or quotes now. */
  before?: ComposerTargetSummary
  /** What it would reply to or quote instead. */
  after?: ComposerTargetSummary
  /** The start of the minimized post's text. */
  preview?: string
  canSaveDraft: boolean
  onClose: () => void
  onMove: () => void
  onSaveAndStartNew: () => void
  onDiscardAndStartNew: () => void
}) {
  const t = useTheme()
  const {t: l} = useLingui()

  if (canMove) {
    return (
      <Prompt.Outer control={control} onClose={onClose}>
        <Prompt.Content>
          <Prompt.TitleText>
            {kind === 'reply' ? (
              <Trans>Reply with your minimized post?</Trans>
            ) : (
              <Trans>Quote with your minimized post?</Trans>
            )}
          </Prompt.TitleText>
          <Prompt.DescriptionText>
            <Trans>
              It keeps everything you wrote. You can remove the reply or quote
              from it at any time.
            </Trans>
          </Prompt.DescriptionText>
          <View style={[a.flex_row, a.align_center, a.gap_sm, a.pb_md]}>
            <TargetCard target={before} />
            <ArrowRightIcon
              size="md"
              fill={t.atoms.text_contrast_medium.color}
              style={a.flex_shrink_0}
            />
            <TargetCard target={after} />
          </View>
        </Prompt.Content>
        <Prompt.Actions>
          <Prompt.Action
            cta={kind === 'reply' ? l`Reply with it` : l`Quote with it`}
            onPress={onMove}
            testID="minimizedComposerMoveBtn"
          />
          <Prompt.Cancel />
        </Prompt.Actions>
      </Prompt.Outer>
    )
  }

  return (
    <Prompt.Outer control={control} onClose={onClose}>
      <Prompt.Content>
        <Prompt.TitleText>
          <Trans>You have a minimized post</Trans>
        </Prompt.TitleText>
        {preview ? <PreviewText text={preview} /> : null}
        <Prompt.DescriptionText>
          <Trans>Do you want to start a new post instead?</Trans>
        </Prompt.DescriptionText>
      </Prompt.Content>
      <Prompt.Actions>
        {canSaveDraft ? (
          <Prompt.Action
            cta={l`Save it as a draft & start new`}
            onPress={onSaveAndStartNew}
            testID="minimizedComposerSaveBtn"
          />
        ) : (
          <Prompt.Action
            cta={l`Discard it & start new`}
            color="negative_subtle"
            onPress={onDiscardAndStartNew}
            testID="minimizedComposerDiscardBtn"
          />
        )}
        <Prompt.Cancel cta={l`Keep it minimized`} />
      </Prompt.Actions>
    </Prompt.Outer>
  )
}

function PreviewText({text}: {text: string}) {
  const t = useTheme()
  return (
    <Text
      emoji
      numberOfLines={2}
      style={[
        a.text_md,
        a.leading_snug,
        a.italic,
        a.pb_sm,
        t.atoms.text_contrast_medium,
      ]}>
      “{text}”
    </Text>
  )
}

/**
 * One side of the before and after: the post being replied to or quoted, or
 * that the post is its own.
 */
function TargetCard({target}: {target?: ComposerTargetSummary}) {
  const t = useTheme()
  const quoteUri = target?.quote?.uri ?? target?.quoteUri
  const {data: fetchedQuote} = usePostQuery(
    !target?.quote && quoteUri ? quoteUri : undefined,
  )
  const quote = target?.quote ?? fetchedQuote

  return (
    <View
      style={[
        a.flex_1,
        a.self_stretch,
        a.gap_xs,
        a.p_sm,
        a.rounded_md,
        a.border,
        t.atoms.border_contrast_low,
      ]}>
      {target?.replyTo ? (
        <TargetPost
          labelText={<Trans>Replying to</Trans>}
          author={target.replyTo.author}
          text={target.replyTo.text}
        />
      ) : null}
      {quoteUri ? (
        <TargetPost
          labelText={<Trans>Quoting</Trans>}
          author={quote?.author}
          text={(quote?.record as {text?: string} | undefined)?.text}
        />
      ) : null}
      {!target?.replyTo && !quoteUri ? (
        <Text
          style={[a.text_sm, a.font_semi_bold, t.atoms.text_contrast_medium]}>
          <Trans>Its own post</Trans>
        </Text>
      ) : null}
    </View>
  )
}

function TargetPost({
  labelText,
  author,
  text,
}: {
  labelText: React.ReactNode
  author?: app.bsky.actor.defs.ProfileViewBasic
  text?: string
}) {
  const t = useTheme()
  const hideDisplayNames = useHideDisplayNames()

  return (
    <View style={[a.gap_2xs]}>
      <Text style={[a.text_xs, a.font_semi_bold, t.atoms.text_contrast_medium]}>
        {labelText}
      </Text>
      {author ? (
        <View style={[a.flex_row, a.align_center, a.gap_xs]}>
          <UserAvatar size={16} avatar={author.avatar} type="user" />
          <Text
            emoji
            numberOfLines={1}
            style={[a.flex_1, a.text_sm, a.font_semi_bold]}>
            {getAuthorPrimaryName(author, {hideDisplayNames})}
          </Text>
        </View>
      ) : null}
      {text ? (
        <Text
          emoji
          numberOfLines={3}
          style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_high]}>
          {text}
        </Text>
      ) : null}
    </View>
  )
}
