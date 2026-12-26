import {useSyncExternalStore} from 'react'

import * as persisted from '#/state/persisted'

function subscribe(notify: () => void) {
  return persisted.onUpdate('compactAccountLabels', notify)
}

function read() {
  return persisted.get('compactAccountLabels') ?? true
}

const skip = () => () => {}
const disabled = () => false

/** Posts without repeated labels don't need to subscribe for header updates. */
export function useCompactAccountLabels(eligible = true) {
  const snapshot = eligible ? read : disabled
  return useSyncExternalStore(eligible ? subscribe : skip, snapshot, snapshot)
}

export function setCompactAccountLabels(enabled: boolean) {
  void persisted.write('compactAccountLabels', enabled)
}
