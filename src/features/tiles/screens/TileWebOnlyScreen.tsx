import {useEffect} from 'react'
import {View} from 'react-native'
import {Trans} from '@lingui/react/macro'

import {atoms as a} from '#/alf'
import * as Layout from '#/components/Layout'
import {Text} from '#/components/Typography'
import {useTilesWebOnlyAlert} from '../warning'

export function TileWebOnlyScreen() {
  const showAlert = useTilesWebOnlyAlert()
  useEffect(() => showAlert(), [showAlert])

  return (
    <Layout.Screen>
      <Layout.Header.Outer>
        <Layout.Header.BackButton />
        <Layout.Header.Content>
          <Layout.Header.TitleText>
            <Trans>Dazzles</Trans>
          </Layout.Header.TitleText>
        </Layout.Header.Content>
        <Layout.Header.Slot />
      </Layout.Header.Outer>
      <Layout.Content>
        <View style={[a.p_lg]}>
          <Text style={a.text_md}>
            <Trans>Open TennaParty in a web browser to play Dazzles.</Trans>
          </Text>
        </View>
      </Layout.Content>
    </Layout.Screen>
  )
}
