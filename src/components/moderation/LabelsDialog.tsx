import {Fragment, useState} from 'react'
import {View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'

import {useGetTimeAgo} from '#/lib/hooks/useTimeAgo'
import {useLabelInfo} from '#/lib/moderation/useLabelInfo'
import {makeProfileLink} from '#/lib/routes/links'
import {SHARP_CORNERS} from '#/lib/shapes'
import {sanitizeHandle} from '#/lib/strings/handles'
import {useLabelDefinitions} from '#/state/preferences'
import {useEnableSquareButtons} from '#/state/preferences/enable-square-buttons'
import {useSession} from '#/state/session'
import {UserAvatar} from '#/view/com/util/UserAvatar'
import {atoms as a, useTheme} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {Button, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import {InlineLinkText} from '#/components/Link'
import {AppealForm} from '#/components/moderation/AppealForm'
import {Text} from '#/components/Typography'
import {type com} from '#/lexicons'
import {Divider} from '../Divider'
import {groupByLabeler} from './accountLabelLayout'

export {useDialogControl as useLabelsDialogControl} from '#/components/Dialog'

export interface LabelsDialogProps {
  control: Dialog.DialogOuterProps['control']
  labels: com.atproto.label.defs.Label[]
  /**
   * Whether the labels are being shown on the user's account or on a post.
   * With `content`, the list may include account-level labels, which get a
   * per-label callout.
   */
  type: 'account' | 'content'
}

export function LabelsDialog(props: LabelsDialogProps) {
  return (
    <Dialog.Outer
      control={props.control}
      nativeOptions={{preventExpansion: true}}>
      <Dialog.Handle />
      <LabelsDialogInner {...props} />
    </Dialog.Outer>
  )
}

function LabelsDialogInner(props: LabelsDialogProps) {
  const {t: l} = useLingui()
  const {currentAccount} = useSession()
  const [appealingLabel, setAppealingLabel] = useState<
    com.atproto.label.defs.Label | undefined
  >(undefined)
  const {labels} = props
  const isAccount = props.type === 'account'
  const isOwn =
    !!currentAccount &&
    labels.every(
      label =>
        label.uri === currentAccount.did ||
        label.uri.startsWith(`at://${currentAccount.did}/`),
    )
  const groups = groupByLabeler(labels)
  const containsSelfLabel = currentAccount && groups.has(currentAccount.did)

  return (
    <Dialog.ScrollableInner
      label={
        !isOwn
          ? l`Labels on this account`
          : isAccount
            ? l`The following labels were applied to your account.`
            : l`The following labels were applied to this post.`
      }>
      {appealingLabel ? (
        <AppealForm
          label={appealingLabel}
          control={props.control}
          onPressBack={() => setAppealingLabel(undefined)}
        />
      ) : (
        <>
          <Text style={[a.text_2xl, a.font_bold, a.pb_xs, a.leading_tight]}>
            {!isOwn ? (
              <Trans>Labels on this account</Trans>
            ) : isAccount ? (
              <Trans>Labels on your account</Trans>
            ) : (
              <Trans>Labels applied to this post</Trans>
            )}
          </Text>
          {isOwn && (
            <Text style={[a.text_md, a.leading_snug]}>
              {containsSelfLabel ? (
                <Trans>
                  You may appeal non-self labels if you feel they were placed in
                  error.
                </Trans>
              ) : (
                <Trans>
                  You may appeal these labels if you feel they were placed in
                  error.
                </Trans>
              )}
            </Text>
          )}

          <View style={[a.py_lg, a.gap_md]}>
            {Array.from(groups, ([src, group]) => (
              <LabelGroup
                key={src}
                src={src}
                labels={group}
                isSelfLabel={isOwn && src === currentAccount?.did}
                isAccount={isAccount}
                control={props.control}
                onPressAppeal={
                  isOwn && src !== currentAccount?.did
                    ? setAppealingLabel
                    : undefined
                }
              />
            ))}
          </View>
        </>
      )}
      <Dialog.Close />
    </Dialog.ScrollableInner>
  )
}

type AppealHandler = (label: com.atproto.label.defs.Label) => void

function LabelGroup({
  src,
  labels,
  isSelfLabel,
  isAccount,
  control,
  onPressAppeal,
}: {
  src: string
  labels: LabelsDialogProps['labels']
  isSelfLabel: boolean
  isAccount: boolean
  control: LabelsDialogProps['control']
  onPressAppeal?: AppealHandler
}) {
  const shapePreference = useEnableSquareButtons()
  const t = useTheme()
  const {labelers} = useLabelDefinitions()
  const creator = labelers.find(labeler => labeler.creator.did === src)?.creator
  const sourceName = creator ? sanitizeHandle(creator.handle, '@') : src

  return (
    <View
      style={[
        a.border,
        t.atoms.border_contrast_low,
        a.rounded_sm,
        a.overflow_hidden,
        shapePreference === 'sharp' && SHARP_CORNERS,
      ]}>
      <View
        style={[
          a.flex_row,
          a.align_center,
          a.gap_sm,
          a.px_md,
          a.py_sm,
          t.atoms.bg_contrast_25,
        ]}>
        {isSelfLabel ? (
          <Text style={t.atoms.text_contrast_medium}>
            <Trans>Labels you applied</Trans>
          </Text>
        ) : (
          <>
            <UserAvatar type="user" size={20} avatar={creator?.avatar} />
            <Text
              style={[a.flex_1, a.leading_snug, t.atoms.text_contrast_medium]}>
              <InlineLinkText
                label={sourceName}
                to={makeProfileLink(creator ?? {did: src, handle: ''})}
                onPress={() => control.close()}>
                {sourceName}
              </InlineLinkText>
            </Text>
          </>
        )}
      </View>
      {labels.map(label => (
        <Fragment key={`${label.val}-${label.uri}`}>
          <Divider />
          <Label
            label={label}
            showAccountCallout={!isAccount && label.uri.startsWith('did:')}
            onPressAppeal={onPressAppeal}
          />
        </Fragment>
      ))}
    </View>
  )
}

function Label({
  label,
  showAccountCallout,
  onPressAppeal,
}: {
  label: com.atproto.label.defs.Label
  showAccountCallout: boolean
  onPressAppeal?: AppealHandler
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const {strings, def} = useLabelInfo(label)
  const isAlert = def.severity === 'alert'
  const timeDiff = useGetTimeAgo({future: true})
  return (
    <View style={[a.p_md, a.gap_sm, a.flex_row]}>
      <View style={[a.flex_1, a.gap_xs]}>
        <Text
          emoji
          aria-label={isAlert ? l`Warning: ${strings.name}` : undefined}
          style={[
            a.font_semi_bold,
            a.text_md,
            isAlert && {color: t.palette.negative_700},
          ]}>
          {strings.name}
        </Text>
        <Text emoji style={[t.atoms.text_contrast_medium, a.leading_snug]}>
          {strings.description}
        </Text>
        {label.exp && (
          <Text
            style={[
              a.leading_snug,
              a.text_sm,
              a.italic,
              t.atoms.text_contrast_medium,
            ]}>
            <Trans>Expires in {timeDiff(Date.now(), label.exp)}</Trans>
          </Text>
        )}
        {showAccountCallout && (
          <Admonition type="info" style={[a.mt_sm]}>
            <Trans>
              This label was applied to the entire user account and will appear
              on all posts.
            </Trans>
          </Admonition>
        )}
      </View>
      {onPressAppeal && (
        <View>
          <Button
            variant="solid"
            color="primary_subtle"
            size="small"
            label={l`Appeal`}
            onPress={() => onPressAppeal(label)}>
            <ButtonText>
              <Trans>Appeal</Trans>
            </ButtonText>
          </Button>
        </View>
      )}
    </View>
  )
}
