import {useEffect, useRef, useState} from 'react'
import {type ViewProps} from 'react-native'
import {requireNativeView} from 'expo'
import {Asset} from 'expo-asset'

const PixelImage = requireNativeView<ViewProps & {path: string}>(
  'ExpoPixelPerfect',
)

export function PetSpriteImage({
  uri,
  onError,
  style,
}: {
  uri: string
  onError?: () => void
  style: ViewProps['style']
}) {
  const [asset, setAsset] = useState<{uri: string; path: string}>()
  const onErrorRef = useRef(onError)
  useEffect(() => {
    onErrorRef.current = onError
  }, [onError])

  useEffect(() => {
    let active = true
    Asset.fromURI(uri)
      .downloadAsync()
      .then(({localUri}) => {
        if (!active) return
        if (!localUri) throw new Error('Missing local pet sprite')
        setAsset({uri, path: localUri})
      })
      .catch(() => {
        if (active) onErrorRef.current?.()
      })
    return () => {
      active = false
    }
  }, [uri])

  return asset?.uri === uri ? (
    <PixelImage accessible={false} path={asset.path} style={style} />
  ) : null
}
