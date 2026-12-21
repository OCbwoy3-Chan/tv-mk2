import {useCallback, useState} from 'react'
import {Pressable, View} from 'react-native'
import {useLingui} from '@lingui/react/macro'
import {useFocusEffect, useNavigation} from '@react-navigation/native'

import {type NavigationProp} from '#/lib/routes/types'
import {SHARP_CORNERS} from '#/lib/shapes'
import {useEnableSquareButtons} from '#/state/preferences/enable-square-buttons'
import {useSetThemePrefs, useThemePrefs} from '#/state/shell'
import {atoms as a, useBreakpoints, useTheme, web} from '#/alf'
import {useMaterialYouPalette} from '#/alf/util/materialYou'
import {ChevronRight_Stroke2_Corner0_Rounded as ChevronIcon} from '#/components/icons/Chevron'
import * as Tooltip from '#/components/Tooltip'
import {Text} from '#/components/Typography'
import {MU_ACTIVE_THEME} from '#/deltas/eurodeltas/muTheme'
import {useDeltasPreferences} from '#/deltas/preferences'
import {IS_WEB} from '#/env'
import {DEFAULT_ACTIVE_THEME} from '#/features/themes/catalog'
import {resolveHueRecord} from '#/features/themes/hue'
import {resolveMaterialYouRecord} from '#/features/themes/materialYou'
import {ThemePreview} from '#/features/themes/ThemePreview'
import {
  getColorSet,
  isSupportedTheme,
  type ThemeSelectionMode,
} from '#/features/themes/types'
import {device} from '#/storage'

export function ThemeQuickSelector() {
  const {t: l} = useLingui()
  const t = useTheme()
  const enableSquareButtons = useEnableSquareButtons()
  const {gtMobile} = useBreakpoints()
  const navigation = useNavigation<NavigationProp>()
  const {activeTheme: storedTheme, colorMode, material3Accent} = useThemePrefs()
  const {euroskyLarpMode} = useDeltasPreferences()
  const {setActiveTheme, setColorMode} = useSetThemePrefs()
  const supportedStoredTheme =
    storedTheme &&
    isSupportedTheme(storedTheme.light.record) &&
    isSupportedTheme(storedTheme.dark.record)
      ? storedTheme
      : undefined
  const activeTheme = euroskyLarpMode
    ? MU_ACTIVE_THEME
    : (supportedStoredTheme ?? DEFAULT_ACTIVE_THEME)
  const palette = useMaterialYouPalette()
  const light = getColorSet(
    resolveHueRecord(
      resolveMaterialYouRecord(
        activeTheme.light.record,
        palette,
        material3Accent,
        IS_WEB,
      ),
      activeTheme.light.hue ?? 0,
    ),
    activeTheme.light.colorSet,
  )
  const dark = getColorSet(
    resolveHueRecord(
      resolveMaterialYouRecord(
        activeTheme.dark.record,
        palette,
        material3Accent,
        IS_WEB,
      ),
      activeTheme.dark.hue ?? 0,
    ),
    activeTheme.dark.colorSet,
  )
  const previewHeight = 92
  const items: {
    id: ThemeSelectionMode
    mode: ThemeSelectionMode
    label: string
    set: typeof light
    secondarySet?: typeof dark
  }[] = [
    {
      id: 'light',
      mode: 'light',
      label: activeTheme.light.record.name,
      set: light,
    },
    {
      id: 'dark',
      mode: 'dark',
      label: activeTheme.dark.record.name,
      set: dark,
    },
    {
      id: 'system',
      mode: 'system',
      label: l`System`,
      set: light,
      secondarySet: dark,
    },
  ]

  return (
    <View style={[a.px_lg, a.py_md, a.gap_sm]}>
      <Text style={[a.text_lg, a.font_bold]}>{l`Theme`}</Text>
      <View style={[a.flex_row, a.flex_wrap, a.gap_md]}>
        {items.map(item => (
          <View
            key={`${item.id}-${Object.values(item.set.colors).join('-')}-${
              item.secondarySet
                ? Object.values(item.secondarySet.colors).join('-')
                : ''
            }`}
            style={[
              {
                flexBasis: gtMobile
                  ? 0
                  : item.mode === 'system'
                    ? '100%'
                    : '46%',
                flexGrow: gtMobile ? 1 : 1,
                minWidth: gtMobile ? 150 : 0,
                maxWidth:
                  gtMobile || item.mode === 'system' ? undefined : '48%',
              },
              web(
                gtMobile
                  ? {}
                  : item.mode === 'system'
                    ? {flexBasis: '100%', maxWidth: '100%'}
                    : {
                        flexBasis: 'calc((100% - 12px) / 2)',
                        maxWidth: 'calc((100% - 12px) / 2)',
                      },
              ),
            ]}>
            <View style={[a.flex_row, a.align_start]}>
              <ThemePreview
                colorSet={item.set}
                secondaryColorSet={item.secondarySet}
                attachedRight={item.mode === 'light' || item.mode === 'dark'}
                previewHeight={previewHeight}
                style={gtMobile ? undefined : {minWidth: 0}}
                label={item.label}
                selected={colorMode === item.mode}
                onPress={() => {
                  if (!euroskyLarpMode && !supportedStoredTheme)
                    setActiveTheme(DEFAULT_ACTIVE_THEME)
                  setColorMode(item.mode)
                }}
              />
              {(item.mode === 'light' || item.mode === 'dark') && (
                <GalleryHint enabled={item.mode === 'light'}>
                  <Pressable
                    accessibilityRole="button"
                    testID={`browseThemes-${item.mode}`}
                    accessibilityLabel={
                      item.mode === 'light'
                        ? l`Browse light themes`
                        : l`Browse dark themes`
                    }
                    accessibilityHint=""
                    onPress={() => {
                      if (!device.get(['themeGalleryNudged'])) {
                        device.set(['themeGalleryNudged'], true)
                      }
                      navigation.navigate('ThemeGallery', {mode: item.mode})
                    }}
                    style={({pressed}) => [
                      a.align_center,
                      a.justify_center,
                      {
                        width: 36,
                        height: previewHeight,
                        backgroundColor: t.palette.contrast_50,
                        borderWidth: 1,
                        borderLeftWidth: 0,
                        borderColor: t.palette.contrast_200,
                        borderTopRightRadius: 8,
                        borderBottomRightRadius: 8,
                        opacity: pressed ? 0.7 : 1,
                      },
                      enableSquareButtons === 'sharp' && SHARP_CORNERS,
                    ]}>
                    <ChevronIcon size="sm" />
                  </Pressable>
                </GalleryHint>
              )}
            </View>
          </View>
        ))}
      </View>
    </View>
  )
}

function GalleryHint({
  enabled,
  children,
}: {
  enabled: boolean
  children: React.ReactNode
}) {
  const {t: l} = useLingui()
  const [showTooltip, setShowTooltip] = useState(false)
  useFocusEffect(
    useCallback(() => {
      if (!enabled || device.get(['themeGalleryNudged'])) return
      const timer = setTimeout(() => {
        if (device.get(['themeGalleryNudged'])) return
        device.set(['themeGalleryNudged'], true)
        setShowTooltip(true)
      }, 600)
      const dismiss = setTimeout(() => setShowTooltip(false), 6600)
      return () => {
        clearTimeout(timer)
        clearTimeout(dismiss)
        setShowTooltip(false)
      }
    }, [enabled]),
  )
  if (!enabled) return children
  const hint = l`Browse more themes`
  return (
    <Tooltip.Outer
      modal={false}
      position="top"
      visible={showTooltip}
      onVisibleChange={open => {
        if (!open) setShowTooltip(false)
      }}>
      <Tooltip.Target>{children}</Tooltip.Target>
      <Tooltip.BubbleText label={hint}>{hint}</Tooltip.BubbleText>
    </Tooltip.Outer>
  )
}
