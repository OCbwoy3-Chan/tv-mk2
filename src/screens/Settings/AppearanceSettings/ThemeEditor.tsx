import {useRef, useState} from 'react'
import {View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'
import {type NativeStackScreenProps} from '@react-navigation/native-stack'

import {type CommonNavigatorParams} from '#/lib/routes/types'
import {useAgent, useSession} from '#/state/session'
import {useThemePrefs} from '#/state/shell'
import {atoms as a, useTheme} from '#/alf'
import {useMaterialYouPalette} from '#/alf/util/materialYou'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import * as SegmentedControl from '#/components/forms/SegmentedControl'
import * as TextField from '#/components/forms/TextField'
import {DotGrid2x3_Stroke2_Corner0_Rounded as GripIcon} from '#/components/icons/DotGrid'
import {PlusLarge_Stroke2_Corner0_Rounded as PlusIcon} from '#/components/icons/Plus'
import {Trash_Stroke2_Corner0_Rounded as TrashIcon} from '#/components/icons/Trash'
import * as Layout from '#/components/Layout'
import {Loader} from '#/components/Loader'
import * as Prompt from '#/components/Prompt'
import {SortablePills} from '#/components/SortablePills'
import * as Toast from '#/components/Toast'
import {Text} from '#/components/Typography'
import {IS_WEB} from '#/env'
import {
  useDeleteTheme,
  usePublishTheme,
  useThemeRecord,
} from '#/features/themes/api'
import {DEFAULT_ACTIVE_THEME, FEATURED_THEMES} from '#/features/themes/catalog'
import {resolveHueRecord} from '#/features/themes/hue'
import {resolveMaterialYouRecord} from '#/features/themes/materialYou'
import {resolveThemeReference} from '#/features/themes/themeReference'
import {
  getColorSet,
  getColorSets,
  HUE_SPECIAL,
  isHueTheme,
  isMaterialYouTheme,
  type SemanticColors,
  THEME_COLLECTION,
  type ThemeMode,
  type ThemeRecord,
  themeRkey,
} from '#/features/themes/types'
import {PairedThemePicker} from './PairedThemePicker'
import {reorderThemeVariants} from './reorderThemeVariants'
import {isHexColor, ThemeEditorColors} from './ThemeEditorColors'
import {ThemeEditorPreview} from './ThemeEditorPreview'

type Props = NativeStackScreenProps<CommonNavigatorParams, 'ThemeEditor'>

export function ThemeEditorScreen({route, navigation}: Props) {
  const {t: l} = useLingui()
  const {currentAccount} = useSession()
  const {activeTheme = DEFAULT_ACTIVE_THEME} = useThemePrefs()
  const {remix, rkey, mode = 'light'} = route.params
  const local =
    remix &&
    [activeTheme.light, activeTheme.dark, ...FEATURED_THEMES].find(
      theme =>
        theme.author === remix.name && theme.uri.endsWith(`/${remix.rkey}`),
    )
  const query = useThemeRecord(
    local ? undefined : (remix?.name ?? currentAccount?.did),
    local ? undefined : (remix?.rkey ?? rkey),
  )
  const source = remix || rkey ? (local ?? query.data) : activeTheme[mode]
  if (!source) {
    return (
      <Layout.Screen>
        <Layout.Header.Outer>
          <Layout.Header.BackButton />
          <Layout.Header.Content>
            <Layout.Header.TitleText>
              <Trans>Theme editor</Trans>
            </Layout.Header.TitleText>
          </Layout.Header.Content>
          <Layout.Header.Slot />
        </Layout.Header.Outer>
        <View style={[a.align_center, a.gap_lg, a.p_2xl]}>
          {query.isPending ? (
            <Loader size="xl" />
          ) : (
            <>
              <Text>
                <Trans>This theme could not be loaded.</Trans>
              </Text>
              <Button
                label={l`Retry`}
                color="secondary"
                size="small"
                onPress={() => void query.refetch()}>
                <ButtonText>
                  <Trans>Retry</Trans>
                </ButtonText>
              </Button>
            </>
          )}
        </View>
      </Layout.Screen>
    )
  }

  const active = activeTheme[source.record.mode]
  return (
    <Editor
      key={route.key}
      route={route}
      navigation={navigation}
      source={source.record}
      preferredColorSet={
        remix?.colorSet ??
        (active.uri === source.uri ? active.colorSet : undefined)
      }
      activeHue={active.uri === source.uri ? active.hue : undefined}
    />
  )
}

function Editor({
  route,
  navigation,
  source,
  preferredColorSet,
  activeHue,
}: Props & {
  source: ThemeRecord
  preferredColorSet?: string
  activeHue?: number
}) {
  const {t: l} = useLingui()
  const agent = useAgent()
  const t = useTheme()
  const materialPalette = useMaterialYouPalette()
  const {currentAccount} = useSession()
  const publish = usePublishTheme()
  const deleteTheme = useDeleteTheme()
  const deletePrompt = Prompt.usePromptControl()
  const pairPicker = Dialog.useDialogControl()
  const isEditing = Boolean(route.params.rkey && !route.params.remix)
  const [saving, setSaving] = useState(false)
  const busy = saving || publish.isPending || deleteTheme.isPending
  // Seed once so a query refresh cannot overwrite edits in progress.
  const [record, setRecord] = useState<ThemeRecord>(() => {
    if (isEditing) return source
    const materialYou = isMaterialYouTheme(source)
    const resolved = materialYou
      ? resolveMaterialYouRecord(
          source,
          materialPalette,
          source.special.accent,
          IS_WEB,
        )
      : resolveHueRecord(source, activeHue ?? 0)
    return {
      ...resolved,
      $type: THEME_COLLECTION,
      name: l`Untitled theme`,
      description: '',
      recommendedPair: undefined,
      createdAt: new Date().toISOString(),
      updatedAt: undefined,
      special:
        route.params.remix && isHueTheme(source) ? source.special : undefined,
      base: materialYou
        ? getColorSet(resolved, preferredColorSet)
        : resolved.base,
      variants: materialYou ? undefined : resolved.variants,
    }
  })
  const [selectedIndex, setSelectedIndex] = useState(0)
  const colorSets = getColorSets(record)
  // Draft names can be empty, duplicated, or edited while a pill is selected.
  const [paletteKeys, setPaletteKeys] = useState(() =>
    colorSets.map((_, i) => String(i)),
  )
  const nextKey = useRef(colorSets.length)
  const selected = colorSets[selectedIndex]
  const isBase = selectedIndex === 0
  const variant = record.variants?.[selectedIndex - 1]
  const valid = colorSets.every(set =>
    Object.values(set.colors).every(isHexColor),
  )
  const nameLabel = isBase ? l`Base name` : l`Variant name`
  const saveLabel = isEditing ? l`Save` : l`Publish`

  const updateSelectedName = (name: string) => {
    setRecord(current =>
      selectedIndex === 0
        ? {...current, base: {...current.base, name}}
        : {
            ...current,
            variants: (current.variants ?? []).map((variant, index) =>
              index === selectedIndex - 1 ? {...variant, name} : variant,
            ),
          },
    )
  }

  const updateColor = (key: keyof SemanticColors, value: string) => {
    setRecord(current => {
      if (selectedIndex === 0) {
        return {
          ...current,
          base: {
            ...current.base,
            colors: {...current.base.colors, [key]: value},
          },
        }
      }
      return {
        ...current,
        variants: (current.variants ?? []).map((variant, index) => {
          if (index !== selectedIndex - 1) return variant
          const colors = {...variant.colors}
          if (value) colors[key] = value
          else delete colors[key]
          return {...variant, colors}
        }),
      }
    })
  }

  const reorderSets = (keys: string[]) => {
    const order = keys.map(key => paletteKeys.indexOf(key))
    if (order.length !== paletteKeys.length || order.includes(-1)) return
    setRecord(current => reorderThemeVariants(current, order))
    setSelectedIndex(order.indexOf(selectedIndex))
    setPaletteKeys(keys)
  }

  const addSet = () => {
    let number = colorSets.length
    const prefix = l`Variant`
    while (colorSets.some(set => set.name === `${prefix} ${number}`)) number++
    const next = {name: `${prefix} ${number}`, colors: {}}
    setRecord(current => ({
      ...current,
      variants: [...(current.variants ?? []), next],
    }))
    setPaletteKeys([...paletteKeys, String(nextKey.current++)])
    setSelectedIndex(colorSets.length)
  }

  const removeSet = () => {
    setRecord(current => ({
      ...current,
      variants: current.variants?.filter(
        (_, index) => index !== selectedIndex - 1,
      ),
    }))
    setPaletteKeys(paletteKeys.filter((_, index) => index !== selectedIndex))
    setSelectedIndex(selectedIndex - 1)
  }

  const pills = colorSets.map((set, index) => {
    const actions: {name: string; label: string}[] = []
    if (index > 0) actions.push({name: 'moveEarlier', label: l`Move earlier`})
    if (index < colorSets.length - 1)
      actions.push({name: 'moveLater', label: l`Move later`})
    const node = (
      <Button
        testID={`themeVariant-${index}`}
        accessibilityActions={actions}
        onAccessibilityAction={({nativeEvent}) => {
          if (!actions.some(action => action.name === nativeEvent.actionName))
            return
          const next = [...paletteKeys]
          const to = index + (nativeEvent.actionName === 'moveEarlier' ? -1 : 1)
          next.splice(index, 1)
          next.splice(to, 0, paletteKeys[index])
          reorderSets(next)
        }}
        label={index === 0 ? l`Edit base colors` : l`Edit variant ${set.name}`}
        size="small"
        color={index === selectedIndex ? 'primary_subtle' : 'secondary'}
        accessibilityState={{selected: index === selectedIndex}}
        style={[{maxWidth: 260}]}
        onPress={() => setSelectedIndex(index)}>
        <View
          style={[
            a.rounded_full,
            a.border,
            t.atoms.border_contrast_low,
            {
              width: 14,
              height: 14,
              backgroundColor: isHexColor(set.colors.accent)
                ? set.colors.accent
                : 'transparent',
            },
          ]}
        />
        <ButtonText emoji numberOfLines={1} style={[a.flex_shrink]}>
          {set.name || l`Untitled`}
        </ButtonText>
        {colorSets.length > 1 && <ButtonIcon icon={GripIcon} size="sm" />}
      </Button>
    )
    return {
      key: paletteKeys[index],
      label: set.name || l`Untitled`,
      node,
      ghost: node,
    }
  })

  const showError = (message: string) => Toast.show(message, {type: 'error'})

  const save = async () => {
    if (!currentAccount || busy) return
    if (!record.name.trim()) {
      showError(l`Give your theme a name.`)
      return
    }
    const names = colorSets.map(set => set.name.trim())
    if (names.includes('') || new Set(names).size !== names.length) {
      showError(l`Give the base and each variant a unique name.`)
      return
    }
    if (!valid) {
      showError(
        l`Use six-digit hex colors, like #ed5345, for the base and all variants.`,
      )
      return
    }
    setSaving(true)
    try {
      let recommendedPair: string | undefined
      try {
        recommendedPair = await resolveThemeReference(
          record.recommendedPair ?? '',
          async handle => {
            const response = await agent.resolveHandle({handle})
            return response.data.did
          },
        )
      } catch {
        showError(l`Enter a valid theme link or AT URI for the paired theme.`)
        return
      }
      const now = new Date().toISOString()
      const result = await publish.mutateAsync({
        rkey: route.params.remix ? undefined : route.params.rkey,
        record: {
          ...record,
          $type: THEME_COLLECTION,
          name: record.name.trim(),
          description: record.description?.trim() || undefined,
          recommendedPair,
          updatedAt: now,
        },
      })
      navigation.replace('Theme', {
        name: currentAccount.handle || currentAccount.did,
        rkey: themeRkey(result.uri),
      })
    } catch (cause) {
      showError(
        cause instanceof Error ? cause.message : l`Could not save theme.`,
      )
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    if (!isEditing || !route.params.rkey || busy) return
    try {
      await deleteTheme.mutateAsync(route.params.rkey)
      navigation.replace('ThemeGallery', {mode: record.mode})
    } catch {
      showError(l`Could not delete theme. Please try again.`)
    }
  }

  return (
    <Layout.Screen>
      <Layout.Header.Outer>
        <Layout.Header.BackButton />
        <Layout.Header.Content>
          <Layout.Header.TitleText>
            {isEditing ? (
              <Trans>Edit theme</Trans>
            ) : route.params.remix ? (
              <Trans>Remix theme</Trans>
            ) : (
              <Trans>New theme</Trans>
            )}
          </Layout.Header.TitleText>
        </Layout.Header.Content>
        <Button
          testID="publishThemeButton"
          label={isEditing ? l`Save changes` : l`Publish theme`}
          size="small"
          color="primary"
          disabled={busy || !currentAccount}
          onPress={() => void save()}>
          <ButtonText>{saving ? <Trans>Saving…</Trans> : saveLabel}</ButtonText>
        </Button>
      </Layout.Header.Outer>
      <Layout.Content contentContainerStyle={[a.pb_5xl]}>
        <View style={[a.px_xl, a.py_lg, a.gap_2xl]}>
          <ThemeEditorPreview
            record={record}
            selected={selected}
            onToggleHue={enabled =>
              setRecord(current => ({
                ...current,
                special: enabled ? {$type: HUE_SPECIAL} : undefined,
              }))
            }
          />
          <View style={[a.gap_lg]}>
            <View style={[a.flex_row, a.flex_wrap, a.align_end, a.gap_lg]}>
              <View style={[a.flex_1, {minWidth: 180}]}>
                <TextField.LabelText>
                  <Trans>Theme name</Trans>
                </TextField.LabelText>
                <TextField.Input
                  testID="themeNameInput"
                  label={l`Theme name`}
                  value={record.name}
                  selectTextOnFocus={!isEditing}
                  onChangeText={name =>
                    setRecord(current => ({...current, name}))
                  }
                />
              </View>
              <View style={[a.flex_1, {minWidth: 180}]}>
                <TextField.LabelText>
                  <Trans>Appearance</Trans>
                </TextField.LabelText>
                <View style={[a.flex_row]}>
                  <SegmentedControl.Root
                    type="radio"
                    label={l`Light or dark mode`}
                    value={record.mode}
                    onChange={(mode: ThemeMode) =>
                      setRecord(current => ({...current, mode}))
                    }>
                    <SegmentedControl.Item
                      label={l`Light`}
                      value="light"
                      aria-checked={record.mode === 'light'}>
                      <SegmentedControl.ItemText>
                        <Trans>Light</Trans>
                      </SegmentedControl.ItemText>
                    </SegmentedControl.Item>
                    <SegmentedControl.Item
                      label={l`Dark`}
                      value="dark"
                      aria-checked={record.mode === 'dark'}>
                      <SegmentedControl.ItemText>
                        <Trans>Dark</Trans>
                      </SegmentedControl.ItemText>
                    </SegmentedControl.Item>
                  </SegmentedControl.Root>
                </View>
              </View>
            </View>
            <View>
              <TextField.LabelText>
                <Trans>Description</Trans>
              </TextField.LabelText>
              <TextField.Input
                label={l`Description`}
                placeholder={l`Describe your theme (optional)`}
                value={record.description ?? ''}
                multiline
                onChangeText={description =>
                  setRecord(current => ({...current, description}))
                }
              />
            </View>
          </View>
          <View
            style={[
              a.gap_md,
              a.border_t,
              a.pt_xl,
              t.atoms.border_contrast_low,
            ]}>
            <View
              style={[a.flex_row, a.align_center, a.justify_between, a.gap_sm]}>
              <Text style={[a.flex_1, a.text_xl, a.font_bold]}>
                <Trans>Base and variants</Trans>
              </Text>
              <Button
                testID="addThemeVariant"
                label={l`Add variant`}
                size="small"
                color="secondary"
                disabled={colorSets.length >= 12}
                onPress={addSet}>
                <ButtonIcon icon={PlusIcon} size="sm" />
                <ButtonText>
                  <Trans>Add</Trans>
                </ButtonText>
              </Button>
            </View>
            {colorSets.length > 1 && (
              <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
                <Trans>Drag to reorder. The first palette is the base.</Trans>
              </Text>
            )}
            {pills.length === 1 ? (
              <View style={[a.align_start]}>{pills[0].node}</View>
            ) : (
              <SortablePills items={pills} onReorder={reorderSets} />
            )}
            <View>
              <TextField.LabelText>{nameLabel}</TextField.LabelText>
              <View style={[a.flex_row, a.align_center, a.gap_sm]}>
                <View style={[a.flex_1]}>
                  <TextField.Input
                    label={nameLabel}
                    value={selected.name}
                    onChangeText={updateSelectedName}
                  />
                </View>
                {!isBase && (
                  <Button
                    label={l`Delete variant`}
                    size="small"
                    shape="square"
                    color="negative_subtle"
                    onPress={removeSet}>
                    <ButtonIcon icon={TrashIcon} size="sm" />
                  </Button>
                )}
              </View>
            </View>
            <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
              {isBase ? (
                <Trans>
                  Variants inherit these colors unless you override them.
                </Trans>
              ) : (
                <Trans>Clear a color to use the base color again.</Trans>
              )}
            </Text>
          </View>
          <ThemeEditorColors
            base={record.base.colors}
            overrides={isBase ? undefined : (variant?.colors ?? {})}
            onChange={updateColor}
          />
          <View style={[a.gap_sm]}>
            <View
              style={[a.flex_row, a.align_center, a.justify_between, a.gap_sm]}>
              <Text style={[a.flex_1, a.text_lg, a.font_bold]}>
                <Trans>Paired theme</Trans>
              </Text>
              <Button
                testID="searchPairedThemeButton"
                label={l`Search your themes`}
                size="small"
                color="secondary"
                disabled={busy || !currentAccount}
                onPress={pairPicker.open}>
                <ButtonText>
                  <Trans>Search</Trans>
                </ButtonText>
              </Button>
            </View>
            <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
              {record.mode === 'light' ? (
                <Trans>Optionally pair this theme with a dark theme.</Trans>
              ) : (
                <Trans>Optionally pair this theme with a light theme.</Trans>
              )}
            </Text>
            <TextField.Input
              testID="pairedThemeInput"
              label={l`Opposite-mode theme link or AT URI`}
              placeholder={l`Theme link or AT URI`}
              value={record.recommendedPair ?? ''}
              autoCapitalize="none"
              autoCorrect={false}
              onChangeText={recommendedPair =>
                setRecord(current => ({
                  ...current,
                  recommendedPair: recommendedPair || undefined,
                }))
              }
            />
          </View>
          {isEditing && (
            <Button
              testID="deleteThemeButton"
              label={l`Delete theme`}
              size="large"
              color="negative_subtle"
              disabled={busy}
              onPress={deletePrompt.open}>
              <ButtonIcon icon={TrashIcon} size="sm" />
              <ButtonText>
                <Trans>Delete theme</Trans>
              </ButtonText>
            </Button>
          )}
        </View>
      </Layout.Content>
      <Prompt.Basic
        control={deletePrompt}
        title={l`Delete theme?`}
        description={l`This will delete your published theme. This action cannot be undone.`}
        confirmButtonCta={l`Delete`}
        confirmButtonColor="negative"
        onConfirm={() => void remove()}
      />
      <PairedThemePicker
        control={pairPicker}
        mode={record.mode === 'light' ? 'dark' : 'light'}
        onSelect={recommendedPair =>
          setRecord(current => ({...current, recommendedPair}))
        }
      />
    </Layout.Screen>
  )
}
