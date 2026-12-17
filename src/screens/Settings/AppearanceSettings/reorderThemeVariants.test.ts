import {WITCHSKY_THEME} from '#/features/themes/catalog'
import {getColorSets} from '#/features/themes/types'
import {reorderThemeVariants} from './reorderThemeVariants'

const theme = {
  ...WITCHSKY_THEME,
  variants: [
    {name: 'Ocean', colors: {accent: '#116699'}},
    {name: 'Snow', colors: {canvas: '#ffffff'}},
  ],
}

test('moving the base preserves every palette and makes the new base complete', () => {
  const [base, ocean, snow] = getColorSets(theme)
  const moved = reorderThemeVariants(theme, [1, 2, 0])
  expect(moved.base).toEqual(ocean)
  expect(getColorSets(moved)).toEqual([ocean, snow, base])
  expect(moved.variants?.[1].colors).toEqual({accent: base.colors.accent})
  expect(reorderThemeVariants(moved, [2, 0, 1])).toEqual(theme)
})

test('moving only variants keeps their original overrides', () => {
  const moved = reorderThemeVariants(theme, [0, 2, 1])
  expect(moved.variants).toEqual([...theme.variants].reverse())
})
