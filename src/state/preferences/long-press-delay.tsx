import {createContext, useContext, useSyncExternalStore} from 'react'

import * as persisted from '#/state/persisted'

const DelayContext = createContext(500)

function subscribe(notify: () => void) {
  return persisted.onUpdate('longPressDelay', notify)
}

function read() {
  return persisted.get('longPressDelay') ?? 500
}

export function Provider({children}: {children: React.ReactNode}) {
  const delay = useSyncExternalStore(subscribe, read, read)
  return <DelayContext value={delay}>{children}</DelayContext>
}

export function useLongPressDelay() {
  return useContext(DelayContext)
}

export function setLongPressDelay(ms: number) {
  void persisted.write('longPressDelay', Math.max(1, Math.min(5000, ms)))
}
