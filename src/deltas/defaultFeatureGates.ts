import * as persisted from '#/state/persisted'
import {DEFAULT_FEATURE_VALUES} from '#/analytics/features'
import {Features} from '#/analytics/features/types'
import {device} from '#/storage'

export const LAST_UPDATE_NOTE = `sorry the feature gates suck`
export const FEATURE_GATES_REVISION = 'dec18-2026-1'

export const defaultFeatureGates = {
  [Features.PostThreadKnownLikersEnable]: false,
  [Features.PostFeedKnownLikersEnable]: false,
  [Features.AtmosphereScreenEnable]: false,
  [Features.PostViewCountsEnable]: false,

  // [Features.PostAtmosphereEmbedEnable]: true,
  [Features.PostEditingEnable]: true,
  [Features.PostEditingNuxEnable]: true,
  [Features.ShareDestinationsEnable]: true,
  [Features.PostImageEnable]: true,
  [Features.WebAppQrCardEnable]: true,
} satisfies Partial<Record<Features, boolean>>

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
