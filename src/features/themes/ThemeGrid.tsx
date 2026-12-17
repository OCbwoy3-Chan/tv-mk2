import {View} from 'react-native'

import {useThemePrefs} from '#/state/shell'
import {atoms as a} from '#/alf'
import {useMaterialYouPalette} from '#/alf/util/materialYou'
import {IS_WEB} from '#/env'
import {useThemeLibrary} from './api'
import {DEFAULT_ACTIVE_THEME} from './catalog'
import {resolveHueRecord} from './hue'
import {materialYouSetForStyle, resolveMaterialYouRecord} from './materialYou'
import {ThemeCard} from './ThemeCard'
import {
  type ActiveThemeSelection,
  isMaterialYouTheme,
  isSupportedTheme,
  type ThemeView,
} from './types'

export function useThemeGrid() {
  const library = useThemeLibrary()
  const {activeTheme} = useThemePrefs()
  const savedByUri = new Map(
    (library.data?.saved ?? []).map(theme => [theme.uri, theme.savedRecordUri]),
  )
  return {
    library,
    savedByUri,
    activeTheme:
      activeTheme &&
      isSupportedTheme(activeTheme.light.record) &&
      isSupportedTheme(activeTheme.dark.record)
        ? activeTheme
        : DEFAULT_ACTIVE_THEME,
  }
}

export function ThemeGrid({
  themes,
  active,
  savedByUri,
}: {
  themes: ThemeView[]
  active: ActiveThemeSelection
  savedByUri: ReadonlyMap<string, string | undefined>
}) {
  const materialPalette = useMaterialYouPalette()
  const {material3Accent, material3Style} = useThemePrefs()

  return (
    <View style={[a.flex_row, a.flex_wrap, a.gap_lg]}>
      {themes.map(theme => {
        const selected = theme.uri === active.uri
        const record = resolveHueRecord(
          resolveMaterialYouRecord(
            theme.record,
            materialPalette,
            material3Accent,
            IS_WEB,
          ),
          selected ? (active.hue ?? 0) : 0,
        )
        return (
          <ThemeCard
            key={`${theme.uri}-${record.base.colors.accent}-${record.base.colors.canvas}`}
            theme={{...theme, record}}
            selectedSetName={
              selected
                ? active.colorSet
                : isMaterialYouTheme(record)
                  ? materialYouSetForStyle(material3Style)
                  : undefined
            }
            selected={selected}
            savedRecordUri={savedByUri.get(theme.uri)}
          />
        )
      })}
    </View>
  )
}
