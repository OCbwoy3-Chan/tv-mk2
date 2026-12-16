import {View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'

import {atoms as a} from '#/alf'
import {Button, ButtonIcon} from '#/components/Button'
import {ArrowsDiagonalIn_Stroke2_Corner0_Rounded as MinimizeIcon} from '#/components/icons/ArrowsDiagonal'
import * as Prompt from '#/components/Prompt'

export function ComposerExitDialog({
  control,
  isEditingDraft,
  canSaveDraft,
  hasPoll = false,
  onSave,
  onEditLater,
  onDiscard,
}: {
  control: Prompt.PromptControlProps
  isEditingDraft: boolean
  canSaveDraft: boolean
  /** Bluesky polls are dropped from saved drafts, so the user is warned. */
  hasPoll?: boolean
  onSave: () => void
  /**
   * Minimizes the composer. Runs when escape or the back gesture closes the
   * prompt, i.e. pressed twice from the composer.
   */
  onEditLater: () => void
  onDiscard: () => void
}) {
  const {t: l} = useLingui()
  return (
    <Prompt.Outer
      control={control}
      testID="composerExitDialog"
      onBack={() => control.close(onEditLater)}>
      <Prompt.Content>
        <View style={[a.flex_row, a.align_start, a.gap_sm]}>
          <View style={[a.flex_1]}>
            <Prompt.TitleText>
              {canSaveDraft ? (
                isEditingDraft ? (
                  <Trans>Save changes?</Trans>
                ) : (
                  <Trans>Save draft?</Trans>
                )
              ) : (
                <Trans>Discard post?</Trans>
              )}
            </Prompt.TitleText>
          </View>
          {/* Same as pressing escape or back again */}
          <Button
            testID="composerExitMinimizeBtn"
            label={l`Minimize`}
            accessibilityHint={l`Hides the post composer to finish later`}
            size="small"
            variant="ghost"
            color="secondary"
            shape="round"
            onPress={() => control.close(onEditLater)}
            style={[{marginTop: -6, marginRight: -6}]}>
            <ButtonIcon icon={MinimizeIcon} size="md" />
          </Button>
        </View>
        <Prompt.DescriptionText>
          {canSaveDraft ? (
            isEditingDraft ? (
              <Trans>
                You have unsaved changes to this draft, would you like to save
                them?
              </Trans>
            ) : (
              <Trans>
                Would you like to save this as a draft to edit later?
              </Trans>
            )
          ) : (
            <Trans>You can only save drafts up to 1000 characters.</Trans>
          )}
          {canSaveDraft && hasPoll && (
            <>
              {' '}
              <Trans>Polls aren’t saved in drafts.</Trans>
            </>
          )}
        </Prompt.DescriptionText>
      </Prompt.Content>
      <Prompt.Actions>
        {canSaveDraft && (
          <Prompt.Action
            cta={isEditingDraft ? l`Save changes` : l`Save draft`}
            onPress={onSave}
            color="primary"
            testID="composerSaveDraftBtn"
          />
        )}
        <Prompt.Cancel cta={l`Keep editing`} />
        <Prompt.Action
          cta={l`Discard`}
          onPress={onDiscard}
          color="negative_subtle"
          testID="composerDiscardBtn"
        />
      </Prompt.Actions>
    </Prompt.Outer>
  )
}
