import {setupI18n} from '@lingui/core'
import {I18nProvider} from '@lingui/react'
import {fireEvent, render} from '@testing-library/react-native'

import {ComposerExitDialog} from '#/components/ComposerExitDialog'

const mockClose = jest.fn<void, [(() => void)?]>()
const i18n = setupI18n({locale: 'en', messages: {en: {}}})

jest.mock('#/components/Prompt', () => {
  const {Pressable, View, Text} = jest.requireActual('react-native')
  return {
    Outer: View,
    Content: View,
    Actions: View,
    TitleText: Text,
    DescriptionText: Text,
    Action: ({
      cta,
      onPress,
      testID,
    }: {
      cta: string
      onPress: () => void
      testID?: string
    }) => (
      <Pressable
        accessibilityRole="button"
        testID={testID}
        onPress={() => mockClose(onPress)}>
        <Text>{cta}</Text>
      </Pressable>
    ),
    Cancel: ({cta}: {cta: string}) => (
      <Pressable
        accessibilityRole="button"
        testID="composerKeepEditingBtn"
        onPress={() => mockClose()}>
        <Text>{cta}</Text>
      </Pressable>
    ),
  }
})

afterEach(() => {
  jest.clearAllMocks()
})

function setup({canSaveDraft = true, isEditingDraft = false} = {}) {
  const onSave = jest.fn()
  const onEditLater = jest.fn()
  const onDiscard = jest.fn()
  const screen = render(
    <I18nProvider i18n={i18n}>
      <ComposerExitDialog
        control={{
          id: 'exit',
          ref: {current: null},
          open: jest.fn(),
          close: mockClose,
        }}
        canSaveDraft={canSaveDraft}
        isEditingDraft={isEditingDraft}
        onSave={onSave}
        onEditLater={onEditLater}
        onDiscard={onDiscard}
      />
    </I18nProvider>,
  )
  return {screen, onSave, onEditLater, onDiscard}
}

it('offers saving, keeping editing and discarding', () => {
  const {screen} = setup()
  for (const label of ['Save draft', 'Keep editing', 'Discard']) {
    expect(screen.getByText(label)).toBeTruthy()
  }
})

it('says save changes when updating a loaded draft', () => {
  const {screen} = setup({isEditingDraft: true})
  expect(screen.getByText('Save changes')).toBeTruthy()
})

it('leaves out saving an over-limit composition', () => {
  const {screen} = setup({canSaveDraft: false})
  expect(screen.queryByTestId('composerSaveDraftBtn')).toBeNull()
  expect(screen.getByText('Discard')).toBeTruthy()
})

it.each(['escape', 'native back'])(
  'minimizes after %s closes the exit prompt',
  () => {
    const {screen, onEditLater} = setup()
    fireEvent(screen.getByTestId('composerExitDialog'), 'back')
    expect(onEditLater).not.toHaveBeenCalled()
    expect(mockClose).toHaveBeenCalledTimes(1)
    mockClose.mock.calls[0][0]?.()
    expect(onEditLater).toHaveBeenCalledTimes(1)
  },
)

it.each(['handle press', 'swipe down', 'backdrop press'])(
  'keeps editing after a %s dismisses the exit prompt',
  () => {
    const {screen, onEditLater, onSave, onDiscard} = setup()
    fireEvent(screen.getByTestId('composerExitDialog'), 'close')
    expect(onEditLater).not.toHaveBeenCalled()
    expect(onSave).not.toHaveBeenCalled()
    expect(onDiscard).not.toHaveBeenCalled()
  },
)

it('minimizes from the button, as escape does', () => {
  const {screen, onEditLater} = setup()
  fireEvent.press(screen.getByTestId('composerExitMinimizeBtn'))
  expect(mockClose).toHaveBeenCalledTimes(1)
  mockClose.mock.calls[0][0]?.()
  expect(onEditLater).toHaveBeenCalledTimes(1)
})
