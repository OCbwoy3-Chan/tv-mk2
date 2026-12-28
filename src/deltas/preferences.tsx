import { createContext, useContext, useEffect, useState } from 'react'
import {type z} from 'zod'

import * as persisted from '#/state/persisted'
import {type deltasPreferencesZodSchema} from '#/deltas/preferencesSchema'

export type DeltasPreferences = {
  defaultFeatureGatesUpdateRevision: string
  featureGateUpdatesEnabled: boolean
  showBlockedMessages: boolean
  showHiddenList: boolean
  showTealNowPlaying: boolean
  showToneIndicators: boolean
  showAddDazzleButton: boolean
  evenMoreCustomizablePostTids: boolean
  atprotoRkeyV2GenerationDefault: 'tid' | 'prefix' | 'suffix'
  atprotoRkeyV2PrefixDefault: string
  atprotoRkeyV2SuffixDefault: string

  tileRecommendations: boolean
  tileHiddenWordCheck: boolean
  atmochiCompanionEnabled: boolean
  euroskyMigrationMode: boolean
  trustEuroskyVerifiers: boolean
  euroskyNotifWorkaround: boolean
  euroskyLarpMode: boolean

  muffin: boolean,

  spoofFediversePost: boolean
  origoMode: boolean

  spoofViaEnabled: boolean
  spoofViaText: string

  gta6Font: boolean
  gta6FontBlobCid: string
}

const defaults: DeltasPreferences = {
  defaultFeatureGatesUpdateRevision: '',
  featureGateUpdatesEnabled: true,
  showBlockedMessages: true,
  showHiddenList: true,
  showTealNowPlaying: true,
  showToneIndicators: true,
  showAddDazzleButton: false,
  evenMoreCustomizablePostTids: false,
  atprotoRkeyV2GenerationDefault: 'tid',
  atprotoRkeyV2PrefixDefault: '',
  atprotoRkeyV2SuffixDefault: '',

  tileRecommendations: false,
  tileHiddenWordCheck: true,
  atmochiCompanionEnabled: false,
  euroskyMigrationMode: false,
  trustEuroskyVerifiers: true,
  euroskyNotifWorkaround: false,
  euroskyLarpMode: false,

  muffin: false,

  spoofFediversePost: false,
  origoMode: false,

  spoofViaEnabled: false,
  spoofViaText: '',

  gta6Font: false,
  gta6FontBlobCid: ''
}

export function resolveDeltasPreferences(
  value: z.infer<typeof deltasPreferencesZodSchema>,
): DeltasPreferences {
  return {
    ...defaults,
    ...Object.fromEntries(
      Object.entries(value ?? {}).filter(
        ([key, v]) => key !== 'euroskyDefaultVerifiers' && v != null,
      ),
    ),
    trustEuroskyVerifiers:
      value?.trustEuroskyVerifiers ??
      value?.euroskyDefaultVerifiers ??
      defaults.trustEuroskyVerifiers,
  }
}

const stateContext = createContext(defaults)
const setContext = createContext<(patch: Partial<DeltasPreferences>) => void>(
  () => { },
)

export function DeltasPreferencesProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const [preferences, setPreferences] = useState(() =>
    resolveDeltasPreferences(persisted.get('deltasPreferences')),
  )

  function update(patch: Partial<DeltasPreferences>) {
    const next = {
      ...resolveDeltasPreferences(persisted.get('deltasPreferences')),
      ...patch,
    }
    setPreferences(next)
    void persisted.write('deltasPreferences', next)
  }

  useEffect(() => {
    return persisted.onUpdate('deltasPreferences', value => {
      setPreferences(resolveDeltasPreferences(value))
    })
  }, [])

  return (
    <stateContext.Provider value={preferences}>
      <setContext.Provider value={update}>{children}</setContext.Provider>
    </stateContext.Provider>
  )
}

export function useDeltasPreferences() {
  return useContext(stateContext)
}

export function useSetDeltasPreference() {
  const update = useContext(setContext)
  return function setPreference<K extends keyof DeltasPreferences>(
    key: K,
    value: DeltasPreferences[K],
  ) {
    update({ [key]: value })
  }
}

export function useAtprotoRkeyV2Settings() {
  const preferences = useDeltasPreferences()
  return {
    generation: preferences.atprotoRkeyV2GenerationDefault,
    prefix: preferences.atprotoRkeyV2PrefixDefault,
    suffix: preferences.atprotoRkeyV2SuffixDefault,
  }
}

export function useSetAtprotoRkeyV2Settings() {
  const update = useContext(setContext)
  return function setSettings(
    value: ReturnType<typeof useAtprotoRkeyV2Settings>,
  ) {
    update({
      atprotoRkeyV2GenerationDefault: value.generation,
      atprotoRkeyV2PrefixDefault: value.prefix,
      atprotoRkeyV2SuffixDefault: value.suffix,
    })
  }
}
