import {type PathProps, type SvgProps} from 'react-native-svg'
import {Image} from 'expo-image'

import {useLogoVariant} from '#/view/icons/useLogoVariant'

export function Logotype({
  fill,
  ...rest
}: {fill?: PathProps['fill']} & SvgProps) {
  const size = Number.parseFloat(String(rest.width ?? 32))
  const logoVariant = useLogoVariant(false)

  // Mu uses the same glyph for its mark and wordmark.
  if (logoVariant === 'mu') return null

  return (
    <Image
      source={require('../../../assets/wordmark.png')}
      accessibilityLabel="tenna.party"
      accessibilityHint=""
      accessibilityIgnoresInvertColors
      style={[{height: size * 0.5, aspectRatio: 992 / 204}]}
    />
  )
}
