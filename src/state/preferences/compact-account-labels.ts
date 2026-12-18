import {useSyncExternalStore} from 'react'

import * as persisted from '#/state/persisted'

function subscribe(notify: () => void) {
  return persisted.onUpdate('compactAccountLabels', notify)
}

function read() {
  return persisted.get('compactAccountLabels') ?? true
}

export function useCompactAccountLabels() {
  return useSyncExternalStore(subscribe, read, read)
}

export function setCompactAccountLabels(enabled: boolean) {
  void persisted.write('compactAccountLabels', enabled)
}
