import {ActivityIndicator} from '#/components/ActivityIndicator'
import {type Props, useCommonSVGProps} from '#/components/icons/common'

export function Loader(props: Props) {
  const {width, fill, style} = useCommonSVGProps(props)
  return (
    <ActivityIndicator
      size={width}
      color={props.color ?? (typeof fill === 'string' ? fill : undefined)}
      style={style}
      testID={props.testID}
      accessibilityLabel={props.accessibilityLabel}
      accessibilityHint={props.accessibilityHint}
    />
  )
}
