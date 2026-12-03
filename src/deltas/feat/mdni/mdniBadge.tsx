import {Pressable, type StyleProp, View, type ViewStyle} from 'react-native'
import {Image} from 'expo-image'
import {Trans, useLingui} from '@lingui/react/macro'
import {useQuery} from '@tanstack/react-query'

import {atoms as a, web} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import {Text} from '#/components/Typography'
import {fetchMdniLabel} from '#/deltas/feat/mdni/labeler'
import {MdniAvatarLongPress} from '#/deltas/feat/mdni/MdniAvatarLongPress'
import {IS_WEB} from '#/env'
import {STALE} from '#/state/queries'
import {createQueryKey} from '#/state/queries/util'

export function MdniBadge({
  did,
  size,
  hasAlert,
  style,
  children,
}: React.PropsWithChildren<{
  did: string
  size: number
  hasAlert: boolean
  style: StyleProp<ViewStyle>
}>) {
  const {t: l} = useLingui()
  const control = Dialog.useDialogControl()
  const {data: expiresAt} = useQuery({
    queryKey: createQueryKey('mdniLabel', {did}),
    queryFn: () => fetchMdniLabel(did),
    staleTime: STALE.MINUTES.FIVE,
  })
  const showBadge = !!expiresAt && expiresAt > Date.now()

  if (!showBadge) return <View style={style}>{children}</View>

  const width = Math.min(32, Math.max(16, Math.round(size * 0.4)))
  const label = l`Minors do not interact`
  const hint = l`Show information about this badge`
  const emoji = (
    <Text
      accessible={false}
      allowFontScaling={false}
      style={[a.text_center, {fontSize: width, lineHeight: width + 2}]}>
      🔞
    </Text>
  )
  const badgeStyle = [a.absolute, a.right_0, {bottom: hasAlert ? width : 0}]
  const avatar = (
    <View style={style} collapsable={false}>
      {children}
      {IS_WEB ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityHint={hint}
          style={badgeStyle}
          onPress={event => {
            event.preventDefault()
            event.stopPropagation()
            control.open()
          }}>
          {emoji}
        </Pressable>
      ) : (
        <View
          accessible
          accessibilityLabel={label}
          accessibilityHint={hint}
          accessibilityActions={[{name: 'activate'}]}
          onAccessibilityAction={() => control.open()}
          pointerEvents="none"
          style={badgeStyle}>
          {emoji}
        </View>
      )}
    </View>
  )

  return (
    <>
      <MdniAvatarLongPress onLongPress={() => control.open()}>
        {avatar}
      </MdniAvatarLongPress>
      <Dialog.Outer control={control} nativeOptions={{preventExpansion: true}}>
        <Dialog.Handle />
        <Dialog.ScrollableInner label={label} style={web({maxWidth: 320})}>
          <View style={[a.align_center, a.pb_md]}>
            <Image
              source={require('#/../assets/badges/telemoji-1f51e.webp')}
              accessible={false}
              accessibilityIgnoresInvertColors
              contentFit="contain"
              style={{width: 128, height: 128}}
            />
          </View>
          <Text style={[a.text_center, a.font_bold, a.text_lg, a.pb_sm]}>
            <Trans>Minors do not interact</Trans>
          </Text>
          <Text style={[a.text_center, a.text_md, a.pb_xl]}>
            <Trans>
              This account is marked MDNI. Please do not interact with it if
              you’re under 18.
            </Trans>
          </Text>
          <Button
            label={l`Okay`}
            onPress={() => control.close()}
            color="primary"
            size="large">
            <ButtonText>
              <Trans>Okay</Trans>
            </ButtonText>
          </Button>
          <Dialog.Close />
        </Dialog.ScrollableInner>
      </Dialog.Outer>
    </>
  )
}
