import {Alert, StyleSheet} from 'react-native'
import {setupI18n} from '@lingui/core'
import {I18nProvider} from '@lingui/react'
import {fireEvent, render} from '@testing-library/react-native'

import {ToneIndicator} from '#/deltas/feat/ToneIndicator'

const mockTarget = jest.fn((_props: unknown) => null)

jest.mock('#/env', () => ({IS_NATIVE: true}))
jest.mock('#/alf', () => ({
  web: () => undefined,
  useTheme: () => ({atoms: {bg_contrast_50: {backgroundColor: '#eee'}}}),
}))
jest.mock('#/components/Tooltip', () => ({
  Outer: ({children}: {children: React.ReactNode}) => children,
  Target: (props: unknown) => mockTarget(props),
  BubbleText: () => null,
}))
jest.mock('#/components/Typography', () => ({
  Text: jest.requireActual<typeof import('react-native')>('react-native').Text,
}))

const i18n = setupI18n({locale: 'en', messages: {en: {}}})

it('keeps the selectable tone indicator as text and anchors its tooltip at the touch', () => {
  const view = render(
    <I18nProvider i18n={i18n}>
      <ToneIndicator
        indicator="srs"
        selectable
        getTouchPoint={() => ({x: 40, y: 100})}
      />
    </I18nProvider>,
  )
  const label = view.getByText('/srs')
  expect(label.props.selectable).toBe(true)
  expect(StyleSheet.flatten(label.props.style)).toMatchObject({
    backgroundColor: '#eee',
  })
  fireEvent.press(label, {
    nativeEvent: {target: 10},
    preventDefault: jest.fn(),
    stopPropagation: jest.fn(),
  })
  expect(mockTarget).toHaveBeenLastCalledWith({point: {x: 40, y: 100}})
  expect(label.props.accessibilityState).toEqual({expanded: true})
})

it('shows the meaning if a native press has no coordinates', () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
  const view = render(
    <I18nProvider i18n={i18n}>
      <ToneIndicator indicator="srs" selectable />
    </I18nProvider>,
  )
  fireEvent.press(view.getByText('/srs'), {
    nativeEvent: {target: 10},
    preventDefault: jest.fn(),
    stopPropagation: jest.fn(),
  })
  expect(alert).toHaveBeenCalledWith('/srs', 'serious')
  alert.mockRestore()
})
