import {View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'

import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {atoms as a} from '#/alf'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import {SearchablePeopleList} from '#/components/dialogs/SearchablePeopleList'
import {PlusLarge_Stroke2_Corner0_Rounded as Plus} from '#/components/icons/Plus'
import * as ProfileCard from '#/components/ProfileCard'
import {VerifierAccount} from './VerifierAccount'

export function VerifierPicker({
  selected,
  multiple,
  disabled,
  onChange,
}: {
  selected: string[]
  multiple: boolean
  disabled: boolean
  onChange: (dids: string[]) => void
}) {
  const {t: l} = useLingui()
  const control = Dialog.useDialogControl()
  const moderationOpts = useModerationOpts()
  return (
    <View style={[a.gap_sm, a.pb_sm]}>
      {selected.map(did => (
        <VerifierAccount
          key={did}
          did={did}
          onRemove={disabled ? undefined : () => onChange(selected.filter(item => item !== did))}
        />
      ))}
      <Button
        label={multiple ? l`Add verifier` : l`Select verifier`}
        size="small"
        variant="ghost"
        color="secondary"
        disabled={disabled}
        style={a.self_start}
        onPress={() => control.open()}>
        <ButtonIcon icon={Plus} />
        <ButtonText>{multiple ? l`Add verifier` : l`Select verifier`}</ButtonText>
      </Button>
      <Dialog.Outer control={control} nativeOptions={{fullHeight: true}}>
        <Dialog.Handle />
        <SearchablePeopleList
          title={multiple ? l`Add verifiers` : l`Select a verifier`}
          excludeSelf={false}
          renderProfileCard={({profile}) => moderationOpts && (
            <View style={[a.flex_row, a.align_center, a.gap_sm, a.px_lg, a.py_sm]}>
              <ProfileCard.Avatar profile={profile} moderationOpts={moderationOpts} disabledPreview />
              <View style={a.flex_1}>
                <ProfileCard.NameAndHandle profile={profile} moderationOpts={moderationOpts} />
              </View>
              <Button
                label={l`Select ${profile.handle}`}
                size="small"
                color="secondary"
                disabled={selected.includes(profile.did)}
                onPress={() => {
                  if (multiple) onChange([...new Set([...selected, profile.did])])
                  else control.close(() => onChange([profile.did]))
                }}>
                <ButtonText>
                  {selected.includes(profile.did) ? <Trans>Selected</Trans> : <Trans>Select</Trans>}
                </ButtonText>
              </Button>
            </View>
          )}
        />
      </Dialog.Outer>
    </View>
  )
}
