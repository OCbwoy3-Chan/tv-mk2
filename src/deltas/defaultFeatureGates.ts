import * as persisted from '#/state/persisted'
import {DEFAULT_FEATURE_VALUES} from '#/analytics/features'
import {Features} from '#/analytics/features/types'
import {device} from '#/storage'

export const LAST_UPDATE_NOTE = 'man vnk vajadzētu aizpisties nahuj'
export const FEATURE_GATES_REVISION = 'dec18-2026-1'

export const defaultFeatureGates = {
  // keep this false by default
  [Features.PostThreadKnownLikersEnable]: false,
  [Features.PostFeedKnownLikersEnable]: false,
  [Features.AtmosphereScreenEnable]: false,
  [Features.PostViewCountsEnable]: false, // <-- not taking chances

  [Features.PostEditingEnable]: true,
  [Features.PostEditingNuxEnable]: true,
  [Features.ShareDestinationsEnable]: true,
  [Features.PostImageEnable]: true,
  [Features.WebAppQrCardEnable]: true,
  [Features.PostAtmosphereEmbedEnable]: true,

  // why is this even a thing
  // [Features.StarterPacksConfig]: Object.freeze({
  //   limit: 9999
  // }),
} satisfies Partial<Record<Features, unknown>>

export function getFeatureGateChanges(overrides?: Record<string, boolean>) {
  const current: Record<string, boolean> = {
    ...DEFAULT_FEATURE_VALUES,
    ...overrides,
  }
  return Object.entries(defaultFeatureGates)
    .map(([gate, after]) => ({gate, before: current[gate] ?? false, after}))
    .filter(({before, after}) => before !== after)
}

export async function applyDefaultFeatureGates(
  changes: Record<string, boolean>,
) {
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
  await persisted.write('deltasPreferences', {
    ...preferences,
    defaultFeatureGatesUpdateRevision: FEATURE_GATES_REVISION,
  })
}
