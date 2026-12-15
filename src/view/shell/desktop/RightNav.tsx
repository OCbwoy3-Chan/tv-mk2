import {useEffect, useState} from 'react'
import {useWindowDimensions, View} from 'react-native'
import {msg} from '@lingui/core/macro'
import {useLingui} from '@lingui/react'
import {Trans} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'

import {FEEDBACK_FORM_URL, HELP_DESK_URL} from '#/lib/constants'
import {userStyle} from '#/lib/userstyles'
import {useSession} from '#/state/session'
import {useLogoVariant} from '#/view/icons/useLogoVariant'
import {DesktopFeeds} from '#/view/shell/desktop/Feeds'
import {DesktopSearch} from '#/view/shell/desktop/Search'
import {SidebarTrendingTopics} from '#/view/shell/desktop/SidebarTrendingTopics'
import {
  atoms as a,
  useGutters,
  useLayoutBreakpoints,
  useTheme,
  web,
} from '#/alf'
import {AppLanguageDropdown} from '#/components/AppLanguageDropdown'
import {CENTER_COLUMN_OFFSET} from '#/components/Layout'
import {InlineLinkText} from '#/components/Link'
import {Portal} from '#/components/Portal'
import {ProgressGuideList} from '#/components/ProgressGuide/List'
import {Text} from '#/components/Typography'
import {
  APP_QR_CARD_MARGIN,
  APP_QR_CARD_WIDTH,
  AppQrCard,
} from '#/features/appQrCard'
import {SidebarLiveEventFeedsBanner} from '#/features/liveEvents/components/SidebarLiveEventFeedsBanner'

function useWebQueryParams() {
  const navigation = useNavigation()
  const [params, setParams] = useState<Record<string, string>>({})

  useEffect(() => {
    return navigation.addListener('state', e => {
      try {
        const {state} = e.data
        const lastRoute = state.routes[state.routes.length - 1]
        setParams(lastRoute.params)
      } catch (err) {}
    })
  }, [navigation, setParams])

  return params
}

export function DesktopRightNav({
  routeName,
  routeParams,
}: {
  routeName: string
  routeParams?: object
}) {
  const t = useTheme()
  const {_} = useLingui()
  const {hasSession, currentAccount} = useSession()
  const logoVariant = useLogoVariant()
  const gutters = useGutters(['base', 0, 'base', 'wide'])
  const isSearchScreen = routeName === 'Search'
  const isMessagesRelatedScreen = routeName.startsWith('Messages')
  const webqueryParams = useWebQueryParams()
  const searchQuery = webqueryParams?.q
  const showExploreScreenDuplicatedContent =
    !isSearchScreen || (isSearchScreen && !!searchQuery)
  const {rightNavVisible, centerColumnOffset, leftNavMinimal} =
    useLayoutBreakpoints()
  const {width: windowWidth} = useWindowDimensions()
  const [height, setHeight] = useState(0)

  if (!rightNavVisible || isMessagesRelatedScreen) {
    return null
  }

  const width = centerColumnOffset ? 250 : 300
  const translateX = 300 + (centerColumnOffset ? CENTER_COLUMN_OFFSET : 0)
  const outerWidth = width + gutters.paddingLeft + 2

  /*
   * The app QR card is fixed to the viewport corner. When it's horizontally
   * over this sidebar it must fit below the sidebar's content. Ignores the
   * scrollbar offset, which is only non-zero while a modal is open.
   */
  const right = windowWidth / 2 + translateX + outerWidth
  const qrCardOverlaps =
    windowWidth - APP_QR_CARD_MARGIN - APP_QR_CARD_WIDTH < right

  return (
    <View
      onLayout={e => setHeight(e.nativeEvent.layout.height)}
      style={[
        userStyle('wsky-sidebar', 'wsky-sidebar--right'),
        gutters,
        a.gap_lg,
        a.pr_2xs,
        web({
          position: 'fixed',
          left: '50%',
          transform: [{translateX}, ...a.scrollbar_offset.transform],
          /**
           * Compensate for the right padding above (2px) to retain intended width.
           */
          width: outerWidth,
          maxHeight: '100vh',
        }),
      ]}>
      {!isSearchScreen && <DesktopSearch />}

      {hasSession && (
        <>
          <DesktopFeeds />
          <ProgressGuideList />
        </>
      )}

      {showExploreScreenDuplicatedContent && <SidebarLiveEventFeedsBanner />}
      {showExploreScreenDuplicatedContent && <SidebarTrendingTopics />}

      <Text style={[a.leading_snug, t.atoms.text_contrast_low]}>
        {hasSession && (
          <>
            <InlineLinkText
              to={FEEDBACK_FORM_URL({
                email: currentAccount?.email,
                handle: currentAccount?.handle,
              })}
              style={[t.atoms.text_contrast_medium]}
              label={_(msg`Feedback`)}>
              {_(msg`Feedback`)}
            </InlineLinkText>
            <Text style={[t.atoms.text_contrast_low]}>{' ∙ '}</Text>
          </>
        )}
        <InlineLinkText
          to="https://tenna.party/about/privacy"
          style={[t.atoms.text_contrast_medium]}
          label={_(msg`Privacy`)}>
          {_(msg`Privacy`)}
        </InlineLinkText>
        <Text style={[t.atoms.text_contrast_low]}>{' ∙ '}</Text>
        <InlineLinkText
          to="https://tenna.party/about/tos"
          style={[t.atoms.text_contrast_medium]}
          label={_(msg`Terms`)}>
          {_(msg`Terms`)}
        </InlineLinkText>
        <Text style={[t.atoms.text_contrast_low]}>{' ∙ '}</Text>
        <InlineLinkText
          label={_(msg`Code`)}
          to={"https://tangled.org/did:plc:3thjdgidhlxp7qzhffroeece"}
          style={[t.atoms.text_contrast_medium]}>
          {_(msg`Code`)}
        </InlineLinkText>
      </Text>
      <Text style={[a.leading_snug, t.atoms.text_contrast_low]}>
        <InlineLinkText
          label={_(msg`Join the tenna.party Fluxer`)}
          to={"https://fluxer.gg/4x3SR8Ui"}
          style={[t.atoms.text_contrast_medium]}>
          {_(msg`Community`)}
        </InlineLinkText>
        <Text style={[t.atoms.text_contrast_low]}>{' ∙ '}</Text>
        <InlineLinkText
          label={_(msg`Join the tenna.party Colibri`)}
          to={"https://colibri.social/invite/did:plc:oktnkedznwwem3g6utonn664/wQppUxbtWv"}
          style={[t.atoms.text_contrast_medium]}>
          {_(msg`Colibri`)}
        </InlineLinkText>
      </Text>


      {logoVariant === 'kawaii' && (
        <Text style={[t.atoms.text_contrast_medium, {marginTop: 12}]}>
          <Trans>
            Kawaii logo by{' '}
            <InlineLinkText
              label={_(msg`Logo by ovvie`)}
              to="https://ovvie.neocities.org/">
              ovvie
            </InlineLinkText>
          </Trans>
        </Text>
      )}

      {!hasSession && leftNavMinimal && (
        <View style={[a.w_full, {height: 32}]}>
          <AppLanguageDropdown />
        </View>
      )}

      {/* Portaled out of this view, whose transform would anchor `fixed` */}
      <Portal>
        <AppQrCard
          routeName={routeName}
          routeParams={routeParams}
          avoidTop={qrCardOverlaps ? height - gutters.paddingBottom : 0}
          aboveBottomBar={leftNavMinimal}
        />
      </Portal>
    </View>
  )
}
