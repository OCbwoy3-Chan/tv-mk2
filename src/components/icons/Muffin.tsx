import {Image} from 'expo-image'

import {type Props, useCommonSVGProps} from './common'

/** Blueberry muffin by gnokii (CC0), https://commons.wikimedia.org/wiki/File:Muffin.svg */
export function MuffinIcon(props: Props) {
  const {width, height} = useCommonSVGProps(props)
  return (
    <Image
      source={require('../../../assets/icons/muffin.png')}
      style={{width, height}}
      contentFit="contain"
      accessible={false}
    />
  )
}
