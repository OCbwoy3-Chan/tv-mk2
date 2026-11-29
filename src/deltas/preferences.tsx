import { createContext, useContext, useEffect, useState } from 'react'
import z from 'zod'

import * as persisted from '#/state/persisted'

export const deltasPreferencesZodSchema = z
  .object({
    showBlockedMessages: z.boolean().optional(),
    showHiddenList: z.boolean().optional(),
    showMdniBadge2: z.boolean().optional(),
    showTealNowPlaying: z.boolean().optional(),
    evenMoreCustomizablePostTids: z.boolean().optional(),
    atprotoRkeyV2GenerationDefault: z
      .enum(['tid', 'prefix', 'suffix'])
      .optional(),
    atprotoRkeyV2PrefixDefault: z.string().optional(),
    atprotoRkeyV2SuffixDefault: z.string().optional(),

    euroskyNotifWorkaround: z.boolean().optional(),

    spoofFediversePost: z.boolean().optional(),
    
    spoofViaEnabled: z.boolean().optional(),
    spoofViaText: z.string().optional(),
    
    gta6Font: z.boolean().optional(),
    gta6FontBlobCid: z.string().optional()


  })
  .optional()

type DeltasPreferences = {
  showBlockedMessages: boolean
  showHiddenList: boolean
  showMdniBadge2: boolean
  showTealNowPlaying: boolean
  evenMoreCustomizablePostTids: boolean
  atprotoRkeyV2GenerationDefault: 'tid' | 'prefix' | 'suffix'
  atprotoRkeyV2PrefixDefault: string
  atprotoRkeyV2SuffixDefault: string

  euroskyNotifWorkaround: boolean

  spoofFediversePost: boolean

  spoofViaEnabled: boolean
  spoofViaText: string

  gta6Font: boolean
  gta6FontBlobCid: string
}

const defaults: DeltasPreferences = {
  showBlockedMessages: true,
  showHiddenList: true,
  showMdniBadge2: false,
  showTealNowPlaying: true,
  evenMoreCustomizablePostTids: false,
  atprotoRkeyV2GenerationDefault: 'tid',
  atprotoRkeyV2PrefixDefault: '',
  atprotoRkeyV2SuffixDefault: '',

  euroskyNotifWorkaround: false,

  spoofFediversePost: false,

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
      Object.entries(value ?? {}).filter(([, v]) => v != null),
    ),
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
