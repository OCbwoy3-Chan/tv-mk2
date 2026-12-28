import {Trans, useLingui} from '@lingui/react/macro'

import * as persisted from '#/state/persisted'
import {DEFAULT_FEATURE_VALUES} from '#/analytics/features'
import {Features} from '#/analytics/features/types'
import {InlineLinkText} from '#/components/Link'
import {type DeltasPreferences} from '#/deltas/preferences'
import {device} from '#/storage'

export const LAST_UPDATE_NOTE = <DeltasSettingsUpdateNote />
export const FEATURE_GATES_REVISION = 'dec29-2026-1'

export function DeltasSettingsUpdateNote() {
  const {t: l} = useLingui()

  return (
    <Trans>
      I kinda had to <InlineLinkText
        to="/profile/did:plc:durcipmx2rwgzzagbiumobs5/post/3n5qyxs4j7k2k"
        label={l`The post`}>
        enable Eurosky's verifiers
      </InlineLinkText> by default. - Kris
    </Trans>
  )
}

export const defaultFeatureGates = {
  // keep this false by default
  [Features.PostThreadKnownLikersEnable]: false,
  [Features.PostFeedKnownLikersEnable]: false,
  [Features.AtmosphereScreenEnable]: false,
  
  [Features.PostViewCountsEnable]: true,
  [Features.ShareDestinationsEnable]: true,
  [Features.PostImageEnable]: true,
  [Features.WebAppQrCardEnable]: true,

  // why is this even a thing
  // [Features.StarterPacksConfig]: Object.freeze({
  //   limit: 9999
  // }),
} satisfies Partial<Record<Features, unknown>>

export const defaultSettings = {
  trustEuroskyVerifiers: true,
} satisfies Partial<DeltasPreferences>

export function getFeatureGateChanges(overrides?: Record<string, boolean>) {
  const current: Record<string, boolean> = {
    ...DEFAULT_FEATURE_VALUES,
    ...overrides,
  }
  return Object.entries(defaultFeatureGates)
    .map(([gate, after]) => ({gate, before: current[gate] ?? false, after}))
    .filter(({before, after}) => before !== after)
}

export function applyDefaultFeatureGates(changes: Record<string, boolean>) {
  const preferences = persisted.readLatest('deltasPreferences')
  if (
    preferences?.defaultFeatureGatesUpdateRevision === FEATURE_GATES_REVISION
  ) {
    return
  }

  device.set(['featureGateOverrides'], {
    ...device.get(['featureGateOverrides']),
    ...changes,
  })
}

export async function applyDefaultSettings(
  changes: Partial<DeltasPreferences>,
) {
  const preferences = persisted.readLatest('deltasPreferences')
  if (
    preferences?.defaultFeatureGatesUpdateRevision === FEATURE_GATES_REVISION
  ) {
    return
  }

  await persisted.write('deltasPreferences', {
    ...preferences,
    ...changes,
    defaultFeatureGatesUpdateRevision: FEATURE_GATES_REVISION,
  })
}
