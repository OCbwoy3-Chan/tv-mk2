import {Fragment, useLayoutEffect, useRef, useState} from 'react'
import {type LayoutChangeEvent, View} from 'react-native'
import {type ModerationCause} from '@bsky/sdk/moderation'
import {plural} from '@lingui/core/macro'
import {useLingui} from '@lingui/react/macro'

import {getModerationCauseKey} from '#/lib/moderation'
import {useGlobalLabelStrings} from '#/lib/moderation/useGlobalLabelStrings'
import {getLabelStrings} from '#/lib/moderation/useLabelInfo'
import {getShapeStyle} from '#/lib/shapes'
import {useLabelDefinitions} from '#/state/preferences'
import {useCompactAccountLabels} from '#/state/preferences/compact-account-labels'
import {useEnableSquareButtons} from '#/state/preferences/enable-square-buttons'
import {UserAvatar} from '#/view/com/util/UserAvatar'
import {atoms as a, useTheme} from '#/alf'
import {AvatarStack} from '#/components/AvatarStack'
import {Button} from '#/components/Button'
import * as Pills from '#/components/Pills'
import {Text} from '#/components/Typography'
import {IS_WEB} from '#/env'
import {type com} from '#/lexicons'
import {
  accountLabelLayout,
  COUNT_GAP,
  COUNT_PADDING,
  DOT_SIZE,
  GAP,
  INNER_GAP,
  SOURCE_SIZE,
} from './accountLabelLayout'
import {LabelsDialog, useLabelsDialogControl} from './LabelsDialog'

type LabelCause = Extract<ModerationCause, {type: 'label'}>

/** Post labels, blurring alerts and non-label causes keep their own controls. */
export function ModerationLabels({
  causes,
  size = 'sm',
  postInset = 0,
  expandedPost = false,
}: {
  causes: ModerationCause[]
  postInset?: number
  expandedPost?: boolean
} & Pills.CommonProps) {
  const compact = useCompactAccountLabels()
  const accounts: LabelCause[] = []
  const other: ModerationCause[] = []
  for (const cause of causes) {
    if (
      compact &&
      cause.type === 'label' &&
      cause.target !== 'content' &&
      cause.source.type === 'labeler' &&
      (cause.labelDef.severity === 'inform' ||
        (cause.labelDef.severity === 'alert' &&
          cause.labelDef.blurs === 'none'))
    ) {
      accounts.push(cause)
    } else {
      other.push(cause)
    }
  }

  return (
    <>
      {other.map(cause => (
        <Pills.Label
          key={getModerationCauseKey(cause)}
          cause={cause}
          size={size}
          noBg={postInset > 0}
        />
      ))}
      {accounts.length > 0 && (
        <AccountLabels
          causes={accounts}
          size={size}
          postInset={postInset}
          expandedPost={expandedPost}
        />
      )}
    </>
  )
}

export function QuietAccountLabels({
  labels,
}: {
  labels: com.atproto.label.defs.Label[]
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const shape = useEnableSquareButtons()
  const control = useLabelsDialogControl()
  const {labelers} = useLabelDefinitions()
  // Keep room for the author and timestamp even on deeply nested replies.
  const sources = [...new Set(labels.map(label => label.src))].slice(0, 3)
  const profiles = sources
    .map(src => labelers.find(l => l.creator.did === src)?.creator)
    .filter(p => p !== undefined)
  return (
    <>
      <Button
        testID="quietAccountLabels"
        label={l`${plural(labels.length, {one: '# account label', other: '# account labels'})}`}
        accessibilityHint={l`Show all account labels and their sources`}
        style={[
          a.self_center,
          a.ml_xs,
          a.flex_shrink_0,
          t.atoms.bg_contrast_25,
          getShapeStyle(shape, a.rounded_xs, a.rounded_full),
          {gap: COUNT_GAP, paddingRight: COUNT_PADDING},
        ]}
        hitSlop={{top: 4, bottom: 4}}
        hoverStyle={t.atoms.bg_contrast_50}
        onPress={e => {
          e.preventDefault()
          e.stopPropagation()
          control.open()
        }}>
        <AvatarStack
          profiles={profiles}
          size={SOURCE_SIZE}
          numPending={sources.length}
        />
        <Text
          style={[
            a.text_xs,
            a.font_semi_bold,
            a.leading_tight,
            t.atoms.text_contrast_medium,
          ]}>
          {labels.length}
        </Text>
      </Button>
      <LabelsDialog control={control} type="account" labels={labels} />
    </>
  )
}

function AccountLabels({
  causes,
  size,
  postInset,
  expandedPost,
}: {
  causes: LabelCause[]
  postInset: number
  expandedPost: boolean
} & Required<Pills.CommonProps>) {
  const {i18n, t: l} = useLingui()
  const globalStrings = useGlobalLabelStrings()
  const {labelers} = useLabelDefinitions()
  const control = useLabelsDialogControl()
  const t = useTheme()
  const shape = useEnableSquareButtons()
  const probes = useRef<React.ComponentRef<typeof View>>(null)
  const [width, setWidth] = useState(0)
  const [sizes, setSizes] = useState<number[]>([])
  const {avatarSize, paddingHorizontal, paddingVertical, minHeight} =
    Pills.labelMetrics[size]
  const textStyle = [
    size === 'lg' ? a.text_sm : a.text_xs,
    a.font_semi_bold,
    a.leading_tight,
    t.atoms.text_contrast_medium,
  ]
  const warningStyle = {color: t.palette.negative_700}
  const countStyle = [...textStyle, {fontVariant: ['tabular-nums' as const]}]
  const names = causes.map(cause =>
    getLabelStrings(i18n.locale, globalStrings, cause.labelDef).name.replace(
      /\s+/g,
      ' ',
    ),
  )
  const creator = (src: string) =>
    labelers.find(l => l.creator.did === src)?.creator

  const total = l`${plural(causes.length, {one: '# label', other: '# labels'})}`

  /*
   * onLayout arrives after the first paint. Read the whole probe row before
   * paint on mount and when a recycled row gets new labels, so we don't
   * flash the total (or the previous post's fit) during navigation.
   */
  const measurementKey = JSON.stringify([size, total, names])
  useLayoutEffect(() => {
    const row = probes.current
    if (!row?.children) return
    // Match RN Web's integer onLayout widths even at fractional breakpoints.
    const rowWidth = IS_WEB
      ? row.clientWidth
      : row.getBoundingClientRect?.().width
    if (!rowWidth) return
    const widths = Array.from(row.children, child =>
      IS_WEB
        ? child.clientWidth
        : Math.ceil(child.getBoundingClientRect().width),
    )
    setWidth(rowWidth)
    setSizes(widths)
  }, [measurementKey])

  // Keep tracking resizes and font changes, but ignore hidden screens.
  const measure = (index: number) => (event: LayoutChangeEvent) => {
    const w = Math.ceil(event.nativeEvent.layout.width)
    if (!w) return
    setSizes(prev => {
      if (prev[index] === w) return prev
      const next = prev.slice()
      next[index] = w
      return next
    })
  }
  const measured =
    width > 0 &&
    sizes[0] > 0 &&
    sizes[1] > 0 &&
    names.every((_, i) => sizes[i + 2] != null)
  const {visible, hiddenCount, sources, overlap} = accountLabelLayout({
    width: width - 2 * paddingHorizontal,
    labels: causes.map((cause, i) => ({
      src: cause.label.src,
      width: sizes[i + 2] ?? Infinity,
    })),
    avatarSize,
    countWidth: sizes[0] ?? Infinity,
    totalWidth: sizes[1] ?? Infinity,
  })
  const count = visible.length ? l`+${hiddenCount}` : total
  const shown = new Set(visible.flatMap(group => group.indices))
  const hasHiddenAlert = causes.some(
    (cause, i) => cause.labelDef.severity === 'alert' && !shown.has(i),
  )
  const summary = Array.from(shown, i => {
    const name = names[i]
    return causes[i].labelDef.severity === 'alert' ? l`Warning: ${name}` : name
  })
  if (hiddenCount) {
    summary.push(hasHiddenAlert ? l`${count}, including warnings` : count)
  }

  return (
    <View
      pointerEvents="box-none"
      style={{
        flexBasis: 120,
        flexGrow: 1,
        flexShrink: 1,
        marginLeft: postInset,
        minHeight,
      }}
      onLayout={e => {
        const w = e.nativeEvent.layout.width
        if (w) setWidth(w)
      }}>
      {/* Keep intrinsic text measurements independent of the visible subset. */}
      <View
        ref={probes}
        aria-hidden
        pointerEvents="none"
        style={[
          a.absolute,
          a.w_full,
          a.flex_row,
          a.overflow_hidden,
          {opacity: 0},
        ]}>
        <Text
          numberOfLines={1}
          style={[countStyle, a.flex_shrink_0]}
          onLayout={measure(0)}>
          {l`+${causes.length - 1}`}
        </Text>
        <Text
          numberOfLines={1}
          style={[countStyle, a.flex_shrink_0]}
          onLayout={measure(1)}>
          {total}
        </Text>
        {names.map((name, i) => (
          <Text
            emoji
            key={i}
            numberOfLines={1}
            style={[textStyle, a.flex_shrink_0]}
            onLayout={measure(i + 2)}>
            {name}
          </Text>
        ))}
      </View>
      {measured && (
        <Button
          testID="compactAccountLabels"
          label={l`Account labels: ${summary.join(', ')}`}
          accessibilityHint={l`Show all account labels and their sources`}
          style={[
            a.self_start,
            a.max_w_full,
            a.justify_start,
            a.overflow_hidden,
            expandedPost && t.atoms.bg_contrast_25,
            getShapeStyle(shape, a.rounded_sm, a.rounded_full),
            {gap: GAP, paddingHorizontal, paddingVertical, minHeight},
          ]}
          hitSlop={{top: 4, bottom: 4}}
          hoverStyle={[t.atoms.bg_contrast_50]}
          onPress={e => {
            e.preventDefault()
            e.stopPropagation()
            control.open()
          }}>
          <>
            {visible.map(({src, indices}) => (
              <View
                key={src}
                style={[a.flex_row, a.align_center, {gap: INNER_GAP}]}>
                <UserAvatar
                  type="user"
                  size={avatarSize}
                  avatar={creator(src)?.avatar}
                />
                {indices.map((i, position) => (
                  <Fragment key={getModerationCauseKey(causes[i])}>
                    {position > 0 && (
                      <View
                        style={[
                          a.rounded_full,
                          {
                            width: DOT_SIZE,
                            height: DOT_SIZE,
                            backgroundColor: t.palette.contrast_400,
                          },
                        ]}
                      />
                    )}
                    <Text
                      emoji
                      style={[
                        textStyle,
                        causes[i].labelDef.severity === 'alert' && warningStyle,
                      ]}
                      numberOfLines={1}>
                      {names[i]}
                    </Text>
                  </Fragment>
                ))}
              </View>
            ))}
          </>
          {hiddenCount > 0 && (
            <View
              style={[
                a.flex_row,
                a.align_center,
                a.flex_shrink,
                t.atoms.bg_contrast_25,
                getShapeStyle(shape, a.rounded_xs, a.rounded_full),
                {gap: COUNT_GAP, paddingRight: COUNT_PADDING},
              ]}>
              <AvatarStack
                profiles={sources.map(creator).filter(p => p !== undefined)}
                size={SOURCE_SIZE}
                overlap={overlap}
                numPending={sources.length}
              />
              <Text
                numberOfLines={1}
                style={[
                  countStyle,
                  a.flex_shrink,
                  hasHiddenAlert && warningStyle,
                ]}>
                {count}
              </Text>
            </View>
          )}
        </Button>
      )}
      <LabelsDialog
        control={control}
        type="account"
        labels={causes.map(c => c.label)}
      />
    </View>
  )
}
