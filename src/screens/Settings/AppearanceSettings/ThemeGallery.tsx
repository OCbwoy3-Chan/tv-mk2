import {View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'
import {type NativeStackScreenProps} from '@react-navigation/native-stack'

import {type CommonNavigatorParams} from '#/lib/routes/types'
import {useSession} from '#/state/session'
import {atoms as a, useTheme} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import {ChevronRight_Stroke2_Corner0_Rounded as ChevronRight} from '#/components/icons/Chevron'
import * as Layout from '#/components/Layout'
import {Link} from '#/components/Link'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {useFeaturedThemeCollections} from '#/features/themes/api'
import {FEATURED_THEMES} from '#/features/themes/catalog'
import {ThemeGrid, useThemeGrid} from '#/features/themes/ThemeGrid'
import {
  FEATURED_THEME_COLLECTION_URI,
  isMaterialYouTheme,
  themeAuthor,
  themeRkey,
  type ThemeView,
} from '#/features/themes/types'

type Props = NativeStackScreenProps<CommonNavigatorParams, 'ThemeGallery'>

export function ThemeGalleryScreen({route, navigation}: Props) {
  const {t: l} = useLingui()
  const t = useTheme()
  const {currentAccount} = useSession()
  const displayMode = route.params.mode === 'light' ? 'light' : 'dark'
  const {library, activeTheme, savedByUri} = useThemeGrid()
  const active = activeTheme[displayMode]
  const collections = useFeaturedThemeCollections(displayMode)
  const loading =
    library.isLoading || collections.some(query => query.isLoading)
  const forMode = (items: ThemeView[]) =>
    items.filter(theme => theme.record.mode === displayMode)
  const sections: {title: string; items: ThemeView[]; uri?: string}[] = [
    {title: l`Saved`, items: forMode(library.data?.saved ?? [])},
    {title: l`Your themes`, items: forMode(library.data?.own ?? [])},
  ]
  for (const {data} of collections) {
    if (!data) continue
    sections.push({
      uri: data.uri,
      title:
        data.uri === FEATURED_THEME_COLLECTION_URI ? l`Featured` : data.name,
      items: forMode(data.themes),
    })
  }
  if (!collections.some(query => query.data)) {
    sections.push({
      uri: FEATURED_THEME_COLLECTION_URI,
      title: l`Featured`,
      items: forMode(FEATURED_THEMES),
    })
  }
  if (
    !sections.some(section =>
      section.items.some(item => item.uri === active.uri),
    )
  ) {
    sections.unshift({title: l`Active`, items: [{...active, source: 'saved'}]})
  }
  const priority = (theme: ThemeView) =>
    isMaterialYouTheme(theme.record) ? 0 : theme.uri === active.uri ? 1 : 2

  return (
    <Layout.Screen>
      <Layout.Header.Outer>
        <Layout.Header.BackButton />
        <Layout.Header.Content>
          <Layout.Header.TitleText>
            {route.params.mode === 'system' ? (
              <Trans>Automatic themes</Trans>
            ) : displayMode === 'light' ? (
              <Trans>Light themes</Trans>
            ) : (
              <Trans>Dark themes</Trans>
            )}
          </Layout.Header.TitleText>
        </Layout.Header.Content>
        {currentAccount ? (
          <Button
            label={l`Create theme`}
            size="small"
            color="primary"
            onPress={() =>
              navigation.navigate('ThemeEditor', {mode: displayMode})
            }>
            <ButtonText>
              <Trans>Create</Trans>
            </ButtonText>
          </Button>
        ) : (
          <Layout.Header.Slot />
        )}
      </Layout.Header.Outer>
      <Layout.Content contentContainerStyle={[a.pb_5xl]}>
        {loading ? (
          <View
            style={[
              a.flex_1,
              a.align_center,
              a.justify_center,
              {minHeight: 360},
            ]}>
            <Loader size="xl" />
          </View>
        ) : library.isError ? (
          <Text style={[a.p_lg, t.atoms.text_contrast_medium]}>
            <Trans>
              Your repo library could not be loaded. Featured themes are still
              available.
            </Trans>
          </Text>
        ) : null}
        {!loading && (
          <View style={[a.px_xl, a.py_lg, a.gap_2xl]}>
            {sections
              .filter(section => section.items.length)
              .map(section => (
                <View key={section.uri ?? section.title} style={[a.gap_md]}>
                  {section.uri ? (
                    <CollectionHeader title={section.title} uri={section.uri} />
                  ) : (
                    <Text style={[a.text_xl, a.font_bold]}>
                      {section.title}
                    </Text>
                  )}
                  <ThemeGrid
                    themes={section.items.sort(
                      (a, b) => priority(a) - priority(b),
                    )}
                    active={active}
                    savedByUri={savedByUri}
                  />
                </View>
              ))}
          </View>
        )}
      </Layout.Content>
    </Layout.Screen>
  )
}

function CollectionHeader({title, uri}: {title: string; uri: string}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const params = {name: themeAuthor(uri), rkey: themeRkey(uri)}
  return (
    <Link
      testID={`openThemeCollection-${params.rkey}`}
      label={l`View theme collection “${title}”`}
      to={{screen: 'ThemeCollection', params}}
      style={[a.flex_row, a.self_start, a.align_center, a.gap_xs]}>
      <Text emoji style={[a.flex_shrink, a.text_xl, a.font_bold]}>
        {title}
      </Text>
      <ChevronRight size="sm" fill={t.atoms.text_contrast_medium.color} />
    </Link>
  )
}
