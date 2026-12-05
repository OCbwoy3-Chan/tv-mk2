import {Image, type ViewStyle} from 'react-native'

import {web} from '#/alf'

export function PetSpriteImage({
  uri,
  onError,
  style,
}: {
  uri: string
  onError?: () => void
  style: ViewStyle
}) {
  return (
    <Image
      accessible={false}
      accessibilityIgnoresInvertColors
      onError={onError}
      source={{uri}}
      resizeMode="stretch"
      style={[style, web({imageRendering: 'pixelated'})]}
    />
  )
}
