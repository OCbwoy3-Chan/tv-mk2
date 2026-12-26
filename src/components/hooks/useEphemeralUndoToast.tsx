import {type AtpAgent} from '@atproto/api'
import {useLingui} from '@lingui/react/macro'

import {type SessionAccount} from '#/state/session'
import * as Toast from '#/components/Toast'
import {useEphemeralAccountError} from './useEphemeralAccountError'
import {useRunWithEphemeralAgent} from './useRunWithEphemeralAgent'

export function useEphemeralUndoToast() {
  const {t: l} = useLingui()
  const runWithEphemeralAgent = useRunWithEphemeralAgent()
  const showEphemeralError = useEphemeralAccountError()

  return function showUndo(
    message: string,
    account: SessionAccount,
    undo: (agent: AtpAgent) => Promise<void>,
  ) {
    async function perform(selected: SessionAccount) {
      try {
        await runWithEphemeralAgent(selected, undo)
      } catch (e) {
        showEphemeralError(e, selected, perform)
      }
    }

    const label = l`Undo`
    Toast.show(
      <Toast.Outer>
        <Toast.Icon />
        <Toast.Text>{message}</Toast.Text>
        <Toast.Action label={label} onPress={() => void perform(account)}>
          {label}
        </Toast.Action>
      </Toast.Outer>,
      {duration: 5000},
    )
  }
}
