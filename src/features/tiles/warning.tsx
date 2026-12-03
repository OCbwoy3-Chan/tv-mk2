import {useCallback, useRef} from 'react'
import {Alert} from 'react-native'
import {useLingui} from '@lingui/react/macro'

import * as Prompt from '#/components/Prompt'
import {device, useStorage} from '#/storage'

/**
 * What a tile is, said once to each device before the first one plays. A tile
 * is code its author wrote, run in a sandbox that keeps it away from the app
 * and the account. What the sandbox cannot do in every browser is stop it
 * from opening a WebRTC connection, which can reveal the viewer's IP address,
 * and nothing stops it from drawing whatever it likes inside the post.
 */
export function useTileWarningCopy() {
  const {t: l} = useLingui()
  return {
    title: l`Play this Dazzle?`,
    description: l`A Dazzle is a small app made by the person who posted it. It runs in a sandbox and can't see your account or this app, but depending on your browser it may be able to see your IP address, and it can show anything inside the post. Only play Dazzles you are comfortable with.`,
    confirm: l`Play`,
  }
}

/** Whether this device has been told what a tile is, and the way to record that. */
export function useTileWarningAcknowledged() {
  const [acknowledged = false, setAcknowledged] = useStorage(device, [
    'tileWarningAcknowledged',
  ])
  return [acknowledged, setAcknowledged] as const
}

/**
 * Gate for a tile the viewer asks to play: `confirm(then)` runs `then` at
 * once on a device that has been told what a tile is, and otherwise asks
 * first and runs it on a yes. Render `prompt` once, anywhere under the
 * component.
 */
export function useTileWarning() {
  const {t: l} = useLingui()
  const copy = useTileWarningCopy()
  const control = Prompt.usePromptControl()
  const [acknowledged, setAcknowledged] = useTileWarningAcknowledged()
  const pendingRef = useRef<(() => void) | undefined>(undefined)

  const confirm = (then: () => void) => {
    if (acknowledged) {
      then()
      return
    }
    pendingRef.current = then
    control.open()
  }

  const prompt = (
    <Prompt.Basic
      control={control}
      title={copy.title}
      description={copy.description}
      confirmButtonCta={copy.confirm}
      cancelButtonCta={l`Cancel`}
      onConfirm={() => {
        setAcknowledged(true)
        const then = pendingRef.current
        pendingRef.current = undefined
        then?.()
      }}
    />
  )

  return {acknowledged, confirm, prompt}
}

export function useTilesWebOnlyAlert() {
  const {t: l} = useLingui()
  const title = l`Dazzles are web-only`
  const description = l`Open TennaParty in a web browser to play Dazzles.`
  const dismiss = l`OK`
  return useCallback(() => {
    Alert.alert(title, description, [{text: dismiss}])
  }, [title, description, dismiss])
}
