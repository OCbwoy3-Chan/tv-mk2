import {useCallback, useMemo, useState} from 'react'
import {LayoutAnimation, Pressable, View} from 'react-native'
import {Image} from 'expo-image'
import {RichText as RichTextAPI} from '@bsky/sdk/richtext'
import {Trans, useLingui} from '@lingui/react/macro'

import {HITSLOP_10} from '#/lib/constants'
import {getAuthorPrimaryName} from '#/lib/strings/display-names'
import {useHideDisplayNames} from '#/state/preferences/hide-display-names'
import {type ComposerOptsPostRef} from '#/state/shell/composer'
import {PreviewableUserAvatar} from '#/view/com/util/UserAvatar'
import {atoms as a, useTheme, utils, web} from '#/alf'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import {OriginalPostLink} from '#/components/Composer/OriginalPostLink'
import {ChainLinkBroken_Stroke2_Corner0_Rounded as DetachIcon} from '#/components/icons/ChainLink'
import {QuoteEmbed} from '#/components/Post/Embed'
import {ProfileBadges} from '#/components/ProfileBadges'
import {PronounPill} from '#/components/PronounPill'
import {Text} from '#/components/Typography'
import {RichText} from '#/components/RichText'
import {useNameStyle} from '#/deltas/feat/avatarDecorations'
import {app} from '#/lexicons'
import * as bsky from '#/types/bsky'
import {parseEmbed} from '#/types/bsky/post'

export function ComposerReplyTo({
  replyTo,
  onRemove,
}: {
  replyTo: ComposerOptsPostRef
  /** Makes the post its own post rather than a reply. */
  onRemove: () => void
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const nameStyle = useNameStyle(replyTo.author.did)
  const hideDisplayNames = useHideDisplayNames()
  const {embed} = replyTo
  const pronouns = replyTo.moderation?.ui('profileView').blur
    ? undefined
    : replyTo.author.pronouns?.trim()

  const [showFull, setShowFull] = useState(false)

  const onPress = useCallback(() => {
    setShowFull(prev => !prev)
    LayoutAnimation.configureNext({
      duration: 350,
      update: {type: 'spring', springDamping: 0.7},
    })
  }, [])

  const quoteEmbed = useMemo(() => {
    if (
      bsky.isType(app.bsky.embed.record.view, embed) &&
      bsky.isType(app.bsky.embed.record.viewRecord, embed.record) &&
      bsky.isType(app.bsky.feed.post, embed.record.value)
    ) {
      return embed
    } else if (
      bsky.isType(app.bsky.embed.recordWithMedia.view, embed) &&
      bsky.isType(app.bsky.embed.record.viewRecord, embed.record.record) &&
      bsky.isType(app.bsky.feed.post, embed.record.record.value)
    ) {
      return embed.record
    }
    return null
  }, [embed])
  const parsedQuoteEmbed = quoteEmbed
    ? parseEmbed({
        $type: 'app.bsky.embed.record#view',
        ...quoteEmbed,
      })
    : null

  const {images, totalNumber} = useMemo(() => {
    if (bsky.isType(app.bsky.embed.images.view, embed)) {
      return {images: embed.images, totalNumber: embed.images.length}
    } else if (bsky.isType(app.bsky.embed.gallery.view, embed)) {
      return {
        images: galleryItemsToImages(embed.items),
        totalNumber: embed.items.length,
      }
    } else if (bsky.isType(app.bsky.embed.recordWithMedia.view, embed)) {
      if (bsky.isType(app.bsky.embed.images.view, embed.media)) {
        return {
          images: embed.media.images,
          totalNumber: embed.media.images.length,
        }
      } else if (bsky.isType(app.bsky.embed.gallery.view, embed.media)) {
        return {
          images: galleryItemsToImages(embed.media.items),
          totalNumber: embed.media.items.length,
        }
      }
    }
    return {images: [], totalNumber: 0}
  }, [embed])
  const showImages =
    images.length > 0 && !replyTo.moderation?.ui('contentMedia').blur

  return (
    <View style={a.mx_lg}>
      <View
        style={[a.flex_row, a.align_start, a.pt_xs, web(a.user_select_text)]}>
        <OriginalPostLink uri={replyTo.uri} kind="reply">
          <PreviewableUserAvatar
            size={42}
            profile={replyTo.author}
            moderation={replyTo.moderation?.ui('avatar')}
            type={replyTo.author.associated?.labeler ? 'labeler' : 'user'}
            disableNavigation
            disableHoverCard
          />
        </OriginalPostLink>
        <Pressable
          style={[a.flex_1, a.pl_md, a.pr_sm, a.gap_2xs]}
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={l`Expand or collapse the full post you are replying to`}
          accessibilityHint="">
          <View style={[a.flex_row, a.align_center, a.pr_xs]}>
            <Text
              style={[
                a.font_semi_bold,
                a.text_md,
                a.leading_snug,
                a.flex_shrink,
                !hideDisplayNames && nameStyle,
              ]}
              numberOfLines={1}
              emoji>
              {getAuthorPrimaryName(replyTo.author, {hideDisplayNames})}
            </Text>
            <ProfileBadges
              profile={replyTo.author}
              size="sm"
              style={[a.pl_xs]}
            />
            <PronounPill
              pronouns={pronouns}
              style={[a.ml_xs, a.flex_shrink_0, {maxWidth: '50%'}]}
            />
          </View>
          <View style={[a.flex_row, a.gap_md]}>
            <View style={[a.flex_1, a.flex_grow]}>
              <RichText
                enableToneIndicators
                value={new RichTextAPI({
                  text: replyTo.text,
                  facets: replyTo.facets,
                })}
                style={[a.text_md, a.leading_snug, t.atoms.text_contrast_high]}
                numberOfLines={!showFull ? 6 : undefined}
                disableLinks
                emojiMultiplier={1}
              />
            </View>
            {showImages && (
              <ComposerReplyToImages
                images={images}
                totalNumber={totalNumber}
              />
            )}
          </View>
          {showFull && parsedQuoteEmbed && parsedQuoteEmbed.type === 'post' && (
            <QuoteEmbed
              embed={parsedQuoteEmbed}
              showPronouns={true}
              linkDisabled
            />
          )}
        </Pressable>
      </View>
      <View style={[a.flex_row, a.align_center, a.mt_xs]}>
        <View style={[a.flex_1, a.border_t, t.atoms.border_contrast_medium]} />
        <Button
          testID="composerRemoveReplyBtn"
          label={l`Detach`}
          accessibilityHint={l`Posts this on its own instead of as a reply`}
          size="tiny"
          variant="ghost"
          color="secondary"
          hitSlop={HITSLOP_10}
          onPress={onRemove}>
          <ButtonIcon icon={DetachIcon} />
          <ButtonText>
            <Trans>Detach</Trans>
          </ButtonText>
        </Button>
      </View>
    </View>
  )
}

function galleryItemsToImages(
  items: app.bsky.embed.gallery.View['items'],
): app.bsky.embed.images.ViewImage[] {
  // The reply-to thumbnail only renders up to 4 tiles; slicing here keeps
  // the existing layout switch valid for galleries up to 10 items.
  return items
    .filter(item => bsky.isType(app.bsky.embed.gallery.viewImage, item))
    .slice(0, 4)
    .map(item => ({
      thumb: item.thumbnail,
      fullsize: item.fullsize,
      alt: item.alt,
      aspectRatio: item.aspectRatio,
    }))
}

function ComposerReplyToImages({
  images,
  totalNumber,
}: {
  images: app.bsky.embed.images.ViewImage[]
  totalNumber: number
}) {
  const t = useTheme()

  return (
    <View
      style={[
        a.rounded_xs,
        a.overflow_hidden,
        a.mt_2xs,
        a.mx_xs,
        {
          height: 64,
          width: 64,
        },
      ]}>
      {(images.length === 1 && (
        <Image
          source={{uri: images[0].thumb}}
          style={[a.flex_1]}
          accessibilityIgnoresInvertColors
          useAppleWebpCodec
        />
      )) ||
        (images.length === 2 && (
          <View style={[a.flex_1, a.flex_row, a.gap_2xs]}>
            <Image
              source={{uri: images[0].thumb}}
              style={[a.flex_1]}
              accessibilityIgnoresInvertColors
              useAppleWebpCodec
            />
            <Image
              source={{uri: images[1].thumb}}
              style={[a.flex_1]}
              accessibilityIgnoresInvertColors
              useAppleWebpCodec
            />
          </View>
        )) ||
        (images.length === 3 && (
          <View style={[a.flex_1, a.flex_row, a.gap_2xs]}>
            <Image
              source={{uri: images[0].thumb}}
              style={[a.flex_1]}
              accessibilityIgnoresInvertColors
              useAppleWebpCodec
            />
            <View style={[a.flex_1, a.gap_2xs]}>
              <Image
                source={{uri: images[1].thumb}}
                style={[a.flex_1]}
                accessibilityIgnoresInvertColors
                useAppleWebpCodec
              />
              <Image
                source={{uri: images[2].thumb}}
                style={[a.flex_1]}
                accessibilityIgnoresInvertColors
                useAppleWebpCodec
              />
            </View>
          </View>
        )) ||
        (images.length === 4 && (
          <View style={[a.flex_1, a.gap_2xs]}>
            <View style={[a.flex_1, a.flex_row, a.gap_2xs]}>
              <Image
                source={{uri: images[0].thumb}}
                style={[a.flex_1]}
                accessibilityIgnoresInvertColors
                useAppleWebpCodec
              />
              <Image
                source={{uri: images[1].thumb}}
                style={[a.flex_1]}
                accessibilityIgnoresInvertColors
                useAppleWebpCodec
              />
            </View>
            <View style={[a.flex_1, a.flex_row, a.gap_2xs]}>
              <Image
                source={{uri: images[2].thumb}}
                style={[a.flex_1]}
                accessibilityIgnoresInvertColors
                useAppleWebpCodec
              />
              <View style={[a.relative, a.flex_1]}>
                <Image
                  source={{uri: images[3].thumb}}
                  style={[a.flex_1]}
                  accessibilityIgnoresInvertColors
                  useAppleWebpCodec
                />
                {totalNumber > 4 && (
                  <View
                    style={[
                      a.absolute,
                      a.inset_0,
                      a.align_center,
                      a.justify_center,
                      {backgroundColor: utils.alpha(t.palette.black, 0.6)},
                    ]}>
                    <Text
                      style={[
                        a.text_xs,
                        a.text_center,
                        t.atoms.shadow_sm,
                        {color: t.palette.white},
                      ]}>
                      <Trans comment="Number of images beyond the first 3">
                        +{totalNumber - 3}
                      </Trans>
                    </Text>
                  </View>
                )}
              </View>
            </View>
          </View>
        ))}
    </View>
  )
}
