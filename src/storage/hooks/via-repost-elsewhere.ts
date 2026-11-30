import {useMemo} from 'react'

import {device, useStorage} from '#/storage'

export function useViaRepostElsewhereAccounts() {
  const [viaRepostElsewhereAccounts = [], setViaRepostElsewhereAccounts] =
    useStorage(device, ['viaRepostElsewhereAccounts'])

  const viaRepostDidsSet = useMemo(
    () => new Set(viaRepostElsewhereAccounts),
    [viaRepostElsewhereAccounts],
  )

  return [
    viaRepostElsewhereAccounts,
    setViaRepostElsewhereAccounts,
    viaRepostDidsSet,
  ] as const
}
