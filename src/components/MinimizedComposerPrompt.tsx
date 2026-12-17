import {useState} from 'react'
import {Pressable, View} from 'react-native'
import {moderatePost} from '@bsky/sdk/moderation'
import {Trans, useLingui} from '@lingui/react/macro'

import {sanitizeDisplayName} from '#/lib/strings/display-names'
import {sanitizeHandle} from '#/lib/strings/handles'
import {postUriToRelativePath, toBskyAppUrl} from '#/lib/strings/url-helpers'
import {useHideDisplayNames} from '#/state/preferences/hide-display-names'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {useResolveLinkQuery} from '#/state/queries/resolve-link'
import {type ComposerOptsPostRef} from '#/state/shell/composer'
import {UserAvatar} from '#/view/com/util/UserAvatar'
import {atoms as a, useTheme} from '#/alf'
import {Button, ButtonIcon} from '#/components/Button'
import {Bubble_Stroke2_Corner2_Rounded as BubbleIcon} from '#/components/icons/Bubble'
import {type Props as SVGIconProps} from '#/components/icons/common'
import {CloseQuote_Stroke2_Corner1_Rounded as QuoteIcon} from '#/components/icons/Quote'
import {TimesLarge_Stroke2_Corner0_Rounded as CloseIcon} from '#/components/icons/Times'
import * as Prompt from '#/components/Prompt'
import {Text} from '#/components/Typography'
import {type app} from '#/lexicons'
import {parseEmbed} from '#/types/bsky/post'

/** What a post replies to or quotes, as far as the prompt shows it. */
export type ComposerTargetSummary = {
  replyTo?: ComposerOptsPostRef
  quote?: app.bsky.feed.defs.PostView
  quoteUri?: string
}

/**
 * Asks what to do with a minimized post when the composer is opened for
 * something else. For a reply or quote, it shows the post being replied to or
 * quoted and asks whether to send the minimized post or a new one. For
 * anything else, offers to save it and start a new post.
 */
export function MinimizedComposerPrompt({
  control,
  kind,
  canMove,
  before,
  after,
  preview,
  canSaveDraft,
  hasPoll,
  isRedraft = false,
  onClose,
  onMove,
  onSaveAndStartNew,
  onDiscardAndStartNew,
}: {
  control: Prompt.PromptControlProps
  /** What the composer was opened for. */
  kind: 'reply' | 'quote' | 'redraft' | 'edit' | 'other'
  /** Whether the minimized post can become this reply or quote instead. */
  canMove: boolean
  /** What the minimized post replies to or quotes now. */
  before?: ComposerTargetSummary
  /** What it would reply to or quote instead. */
  after?: ComposerTargetSummary
  /** The start of the minimized post's text. */
  preview?: string
  canSaveDraft: boolean
  /** Bluesky polls are dropped from saved drafts. */
  hasPoll: boolean
  /**
   * Whether the minimized post redrafts another, which only gets deleted if
   * it's posted from here.
   */
  isRedraft?: boolean
  onClose: () => void
  onMove: () => void
  onSaveAndStartNew: () => void
  onDiscardAndStartNew: () => void
}) {
  const {t: l} = useLingui()

  if (canMove) {
    return (
      <Prompt.Outer
        control={control}
        onClose={onClose}
        webOptions={{maxWidth: 420}}>
        <MoveChoice
          control={control}
          kind={kind}
          before={before}
          after={after}
          preview={preview}
          canSaveDraft={canSaveDraft}
          hasPoll={hasPoll}
          isRedraft={isRedraft}
          onMove={onMove}
          onSaveAndStartNew={onSaveAndStartNew}
          onDiscardAndStartNew={onDiscardAndStartNew}
        />
      </Prompt.Outer>
    )
  }

  return (
    <Prompt.Outer
      control={control}
      onClose={onClose}
      webOptions={{maxWidth: 400}}>
      <Prompt.Content>
        <View style={[a.flex_row, a.align_start, a.gap_sm]}>
          <View style={[a.flex_1]}>
            <Prompt.TitleText>
              {kind === 'redraft' ? (
                <Trans>Redraft this post?</Trans>
              ) : kind === 'edit' ? (
                <Trans>Edit this post?</Trans>
              ) : (
                <Trans>Start a new post?</Trans>
              )}
            </Prompt.TitleText>
          </View>
          <CloseButton control={control} />
        </View>
        <Prompt.DescriptionText>
          {canSaveDraft ? (
            <Trans>
              Save your minimized post as a draft so you can finish it later.
            </Trans>
          ) : (
            <Trans>
              Your minimized post can’t be saved as a draft. Starting fresh will
              discard it.
            </Trans>
          )}
          {canSaveDraft && hasPoll && (
            <>
              {' '}
              <Trans>Polls aren’t saved in drafts.</Trans>
            </>
          )}
          {isRedraft && (
            <>
              {' '}
              <Trans>It’s a redraft, so the post it redrafts stays up.</Trans>
            </>
          )}
        </Prompt.DescriptionText>
        {preview ? <PreviewText text={preview} /> : null}
      </Prompt.Content>
      <Prompt.Actions>
        {canSaveDraft ? (
          <Prompt.Action
            cta={
              kind === 'redraft'
                ? l`Save draft & redraft`
                : kind === 'edit'
                  ? l`Save draft & edit`
                  : l`Save draft & start fresh`
            }
            onPress={onSaveAndStartNew}
            testID="minimizedComposerSaveBtn"
          />
        ) : (
          <Prompt.Action
            cta={
              kind === 'redraft'
                ? l`Discard & redraft`
                : kind === 'edit'
                  ? l`Discard & edit`
                  : l`Discard & start fresh`
            }
            color="negative_subtle"
            onPress={onDiscardAndStartNew}
            testID="minimizedComposerDiscardBtn"
          />
        )}
      </Prompt.Actions>
    </Prompt.Outer>
  )
}

function CloseButton({control}: {control: Prompt.PromptControlProps}) {
  const {t: l} = useLingui()
  return (
    <Button
      testID="minimizedComposerCloseBtn"
      label={l`Close`}
      accessibilityHint={l`Keeps your post minimized`}
      size="small"
      variant="ghost"
      color="secondary"
      shape="round"
      onPress={() => control.close()}
      style={{marginTop: -6, marginRight: -6}}>
      <ButtonIcon icon={CloseIcon} size="md" />
    </Button>
  )
}

/**
 * Shows the post being replied to or quoted, then asks what to send with it:
 * the minimized post, or a new one (saving or discarding the minimized one).
 */
function MoveChoice({
  control,
  kind,
  before,
  after,
  preview,
  canSaveDraft,
  hasPoll,
  isRedraft,
  onMove,
  onSaveAndStartNew,
  onDiscardAndStartNew,
}: {
  control: Prompt.PromptControlProps
  kind: 'reply' | 'quote' | 'redraft' | 'edit' | 'other'
  before?: ComposerTargetSummary
  after?: ComposerTargetSummary
  preview?: string
  canSaveDraft: boolean
  hasPoll: boolean
  isRedraft: boolean
  onMove: () => void
  onSaveAndStartNew: () => void
  onDiscardAndStartNew: () => void
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const [choice, setChoice] = useState<'minimized' | 'new'>('minimized')
  const isReply = kind === 'reply'
  const quote = after?.quote ?? after?.quoteUri
  const oldReplyHandle = before?.replyTo?.author.handle
  const hadQuote = !!(before?.quote ?? before?.quoteUri)

  // Replying keeps the post's quote, and quoting replaces it
  const oldReply = oldReplyHandle && sanitizeHandle(oldReplyHandle, '@')
  let movedNote: string | undefined
  if (oldReply && hadQuote) {
    movedNote = isReply
      ? l`Drops its reply to ${oldReply} but keeps its quote`
      : l`Drops its reply to ${oldReply} and replaces its quote`
  } else if (oldReply) {
    movedNote = l`Drops its reply to ${oldReply}`
  } else if (hadQuote) {
    movedNote = isReply ? l`Keeps its quote` : l`Replaces its current quote`
  }
  const newPostNote = !canSaveDraft
    ? l`Your minimized post will be discarded`
    : hasPoll
      ? l`Your minimized post goes to drafts, without its poll`
      : l`Your minimized post goes to drafts`

  return (
    <>
      <Prompt.Content>
        <View style={[a.flex_row, a.align_center, a.gap_sm, a.pb_xs]}>
          <View style={[a.flex_1]}>
            <TargetLabel
              icon={isReply ? BubbleIcon : QuoteIcon}
              label={isReply ? l`Reply to` : l`Quote`}
            />
          </View>
          <CloseButton control={control} />
        </View>
        <View
          style={[
            a.gap_sm,
            a.p_md,
            a.rounded_md,
            a.border,
            t.atoms.border_contrast_low,
          ]}>
          {after?.replyTo ? (
            <TargetPost post={after.replyTo} />
          ) : typeof quote === 'string' ? (
            <ResolvedQuote uri={quote} />
          ) : quote ? (
            <TargetPost post={quote} />
          ) : null}
        </View>
        <Text style={[a.pt_md, a.text_lg, a.font_semi_bold]}>
          <Trans context="minimized-post-choice">With…</Trans>
        </Text>
        <View role="radiogroup" style={[a.gap_sm, a.pb_xs]}>
          <ChoiceOption
            testID="minimizedComposerChoiceMinimized"
            selected={choice === 'minimized'}
            onSelect={() => setChoice('minimized')}
            title={l`Your minimized post`}
            quotedText={preview}
            notes={[
              movedNote,
              isRedraft && l`Still replaces the post it redrafts once posted`,
            ]}
          />
          <ChoiceOption
            testID="minimizedComposerChoiceNew"
            selected={choice === 'new'}
            onSelect={() => setChoice('new')}
            title={l`A new post`}
            notes={[newPostNote, isRedraft && l`The post it redrafts stays up`]}
            negative={!canSaveDraft}
          />
        </View>
      </Prompt.Content>
      <Prompt.Actions>
        <Prompt.Action
          cta={isReply ? l`Reply` : l`Quote`}
          color={choice === 'new' && !canSaveDraft ? 'negative' : 'primary'}
          onPress={
            choice === 'minimized'
              ? onMove
              : canSaveDraft
                ? onSaveAndStartNew
                : onDiscardAndStartNew
          }
          testID="minimizedComposerConfirmBtn"
        />
      </Prompt.Actions>
    </>
  )
}

function ChoiceOption({
  testID,
  selected,
  onSelect,
  title,
  quotedText,
  notes = [],
  negative = false,
}: {
  testID: string
  selected: boolean
  onSelect: () => void
  title: string
  /** The start of a post, shown in quotes. */
  quotedText?: string
  /** Lines saying what choosing it does; empty ones are skipped. */
  notes?: (string | false | undefined)[]
  /** Whether choosing this loses something. */
  negative?: boolean
}) {
  const t = useTheme()
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityState={{checked: selected}}
      accessibilityLabel={[title, quotedText, ...notes]
        .filter(Boolean)
        .join('. ')}
      accessibilityHint=""
      onPress={onSelect}
      style={[
        a.flex_row,
        a.align_start,
        a.gap_md,
        a.p_md,
        a.rounded_md,
        a.border,
        selected
          ? {
              borderColor: t.palette.primary_500,
              backgroundColor: t.palette.primary_25,
            }
          : t.atoms.border_contrast_low,
      ]}>
      <View
        style={[
          a.rounded_full,
          {
            width: 20,
            height: 20,
            marginTop: 1,
            borderWidth: selected ? 6 : 2,
            borderColor: selected
              ? t.palette.primary_500
              : t.palette.contrast_300,
          },
        ]}
      />
      <View style={[a.flex_1, a.gap_2xs]}>
        <Text style={[a.text_md, a.font_semi_bold]}>{title}</Text>
        {quotedText ? (
          <Text
            emoji
            numberOfLines={2}
            style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_high]}>
            “{quotedText}”
          </Text>
        ) : null}
        {notes.filter(Boolean).map((note, index) => (
          <Text
            key={index}
            style={[
              a.text_sm,
              a.leading_snug,
              negative && index === 0
                ? {color: t.palette.negative_500}
                : t.atoms.text_contrast_medium,
            ]}>
            {note}
          </Text>
        ))}
      </View>
    </Pressable>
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

function TargetLabel({
  icon: Icon,
  label,
}: {
  icon: React.ComponentType<SVGIconProps>
  label: string
}) {
  const t = useTheme()
  return (
    <View style={[a.flex_row, a.align_center, a.gap_xs]}>
      <Icon
        size="sm"
        fill={t.atoms.text_contrast_medium.color}
        style={a.flex_shrink_0}
      />
      <Text style={[a.flex_shrink, a.text_sm, t.atoms.text_contrast_medium]}>
        {label}
      </Text>
    </View>
  )
}

function ResolvedQuote({uri}: {uri: string}) {
  // Match LazyQuoteEmbed's cache key for app URLs and deep-linked AT URIs.
  const path = uri.startsWith('at://') ? postUriToRelativePath(uri) : undefined
  const {data, isPending} = useResolveLinkQuery(path ? toBskyAppUrl(path) : uri)
  if (data?.type === 'record' && data.kind === 'post') {
    return <TargetPost post={data.view} />
  }
  return (
    <Text>
      {isPending ? <Trans>Loading…</Trans> : <Trans>Post unavailable</Trans>}
    </Text>
  )
}

function TargetPost({
  post,
}: {
  post: ComposerOptsPostRef | app.bsky.feed.defs.PostView
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const hideDisplayNames = useHideDisplayNames()
  const moderationOpts = useModerationOpts()
  const {author, embed} = post
  const moderation =
    'record' in post
      ? moderationOpts && moderatePost(post, moderationOpts)
      : post.moderation
  const name =
    !hideDisplayNames &&
    sanitizeDisplayName(author.displayName ?? '', moderation?.ui('profileView'))
  const record = 'record' in post ? post.record : post
  let text = typeof record.text === 'string' ? record.text.trim() : ''
  if (moderation?.ui('contentList').blur) {
    text = l`Hidden post`
  } else if (!text && (embed || record.embed)) {
    text =
      parseEmbed(embed).type === 'post' ? l`Quoted post` : l`Post with media`
  }

  return (
    <>
      <View style={[a.flex_row, a.align_center, a.gap_sm]}>
        <UserAvatar
          size={36}
          avatar={author.avatar}
          type={author.associated?.labeler ? 'labeler' : 'user'}
          moderation={moderation?.ui('avatar')}
        />
        <View style={[a.flex_1]}>
          {name ? (
            <Text emoji numberOfLines={1} style={[a.text_md, a.font_semi_bold]}>
              {name}
            </Text>
          ) : null}
          <Text
            emoji
            numberOfLines={1}
            style={name ? t.atoms.text_contrast_medium : a.font_semi_bold}>
            {sanitizeHandle(author.handle, '@')}
          </Text>
        </View>
      </View>
      {text ? (
        <Text
          emoji
          numberOfLines={5}
          style={[a.text_md, a.leading_snug, t.atoms.text_contrast_high]}>
          {text}
        </Text>
      ) : null}
    </>
  )
}
