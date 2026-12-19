import {View} from 'react-native'
import {Trans} from '@lingui/react/macro'

import {atoms as a, useTheme} from '#/alf'
import {Text} from '#/components/Typography'
import {type LocalVerification} from './verification'
import {VerifierAccount} from './VerifierAccount'

export function LocalVerificationEntries({entries}: {entries: LocalVerification[]}) {
  const t = useTheme()
  if (!entries.length) return null
  return (
    <View style={[a.gap_lg]}>
      {entries.map(entry => (
        <View key={entry.issuer} style={[a.gap_xs]}>
          <VerifierAccount did={entry.issuer} />
        </View>
      ))}
    </View>
  )
}
