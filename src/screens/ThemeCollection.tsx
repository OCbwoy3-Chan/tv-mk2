import {useState} from 'react'
import {View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'
import {type NativeStackScreenProps} from '@react-navigation/native-stack'

import {useRichText} from '#/lib/hooks/useRichText'
import {useSetTitle} from '#/lib/hooks/useSetTitle'
import {type CommonNavigatorParams} from '#/lib/routes/types'
import {shareUrl} from '#/lib/sharing'
import {sanitizeHandle} from '#/lib/strings/handles'
import {useProfileQuery} from '#/state/queries/profile'
import {atoms as a, platform, useTheme} from '#/alf'
import {useThemeName} from '#/alf/util/useColorModeTheme'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import * as SegmentedControl from '#/components/forms/SegmentedControl'
import {ArrowOutOfBoxModified_Stroke2_Corner2_Rounded as ShareIcon} from '#/components/icons/ArrowOutOfBox'
import * as Layout from '#/components/Layout'
import {InlineLinkText} from '#/components/Link'
import {Loader} from '#/components/Loader'
import {RichText} from '#/components/RichText'
import {Text} from '#/components/Typography'
import {useThemeCollectionQuery} from '#/features/themes/api'
import {ThemeGrid, useThemeGrid} from '#/features/themes/ThemeGrid'
import {type ThemeMode, type ThemeView} from '#/features/themes/types'
import {themeCollectionShareUrl} from '#/features/themes/urls'

export function ThemeCollectionScreen({
  route,
}: NativeStackScreenProps<CommonNavigatorParams, 'ThemeCollection'>) {
  const {t: l} = useLingui()
  const t = useTheme()
  const {name, rkey} = route.params
  const query = useThemeCollectionQuery(name, rkey)
  const collection = query.data
  useSetTitle(collection?.name)
  const creator = useProfileQuery({did: name})
  const handle = creator.data?.handle ?? name
  const [description] = useRichText(collection?.description ?? '')

  return (
    <Layout.Screen>
      <Layout.Header.Outer>
        <Layout.Header.BackButton />
        <Layout.Header.Content>
          <Layout.Header.TitleText>
            <Trans>Theme collection</Trans>
          </Layout.Header.TitleText>
        </Layout.Header.Content>
        <Layout.Header.Slot>
          {collection && (
            <Button
              testID="shareThemeCollection"
              label={l`Share theme collection`}
              size="small"
              color="secondary"
              shape="round"
              onPress={() =>
                void shareUrl(themeCollectionShareUrl(name, rkey))
              }>
              <ButtonIcon icon={ShareIcon} size="sm" />
            </Button>
          )}
        </Layout.Header.Slot>
      </Layout.Header.Outer>
      <Layout.Content contentContainerStyle={[a.pb_5xl]}>
        {query.isPending ? (
          <View style={[a.align_center, a.py_5xl]}>
            <Loader size="xl" />
          </View>
        ) : !collection ? (
          <View style={[a.align_center, a.gap_lg, a.px_xl, a.py_5xl]}>
            <Text style={[a.text_md, t.atoms.text_contrast_medium]}>
              <Trans>This theme collection could not be loaded.</Trans>
            </Text>
            <Button
              label={l`Retry`}
              size="small"
              color="secondary"
              onPress={() => void query.refetch()}>
              <ButtonText>
                <Trans>Retry</Trans>
              </ButtonText>
            </Button>
          </View>
        ) : (
          <View style={[a.px_xl, a.py_lg, a.gap_2xl]}>
            <View
              style={[a.gap_md, a.p_lg, a.rounded_lg, t.atoms.bg_contrast_25]}>
              <View style={[a.gap_xs]}>
                <Text emoji style={[a.text_3xl, a.font_bold]}>
                  {collection.name}
                </Text>
                <Text style={[t.atoms.text_contrast_medium]}>
                  <Trans>
                    by{' '}
                    <InlineLinkText
                      label={l`View collection creator’s profile`}
                      to={{screen: 'Profile', params: {name}}}
                      style={[a.font_bold, t.atoms.text_contrast_medium]}>
                      {sanitizeHandle(handle, '@')}
                    </InlineLinkText>
                  </Trans>
                </Text>
              </View>
              {collection.description ? (
                <RichText
                  testID="themeCollectionDescription"
                  style={[a.text_md]}
                  selectable={platform({android: false, default: true})}
                  value={description}
                  enableTags
                  authorHandle={handle}
                />
              ) : null}
            </View>
            <CollectionThemes key={collection.uri} themes={collection.themes} />
          </View>
        )}
      </Layout.Content>
    </Layout.Screen>
  )
}

function CollectionThemes({themes}: {themes: ThemeView[]}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const {activeTheme, savedByUri} = useThemeGrid()
  const themeName = useThemeName()
  const [mode, setMode] = useState<ThemeMode>(
    themeName === 'light' ? 'light' : 'dark',
  )
  const visible = themes.filter(theme => theme.record.mode === mode)

  return (
    <>
      <View style={[a.flex_row]}>
        <SegmentedControl.Root
          type="tabs"
          label={l`Filter themes by appearance`}
          value={mode}
          onChange={setMode}>
          {(['light', 'dark'] as const).map(value => {
            const label = value === 'light' ? l`Light` : l`Dark`
            return (
              <SegmentedControl.Item
                key={value}
                value={value}
                label={label}
                aria-selected={mode === value}
                testID={`themeFilter-${value}`}>
                <SegmentedControl.ItemText>{label}</SegmentedControl.ItemText>
              </SegmentedControl.Item>
            )
          })}
        </SegmentedControl.Root>
      </View>
      {visible.length > 0 ? (
        <ThemeGrid
          themes={visible}
          active={activeTheme[mode]}
          savedByUri={savedByUri}
        />
      ) : (
        <Text style={[a.text_md, t.atoms.text_contrast_medium]}>
          {mode === 'light' ? (
            <Trans>There are no light themes in this collection.</Trans>
          ) : (
            <Trans>There are no dark themes in this collection.</Trans>
          )}
        </Text>
      )}
    </>
  )
}
