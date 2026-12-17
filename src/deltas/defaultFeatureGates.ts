import * as persisted from '#/state/persisted'
import {DEFAULT_FEATURE_VALUES} from '#/analytics/features'
import {Features} from '#/analytics/features/types'
import {device} from '#/storage'

export const LAST_UPDATE_NOTE = `disabled atmosphere screen as it doesnt work yet (kris.kralsei.stream)`
export const FEATURE_GATES_REVISION = 'dec17-2026-2'

export const defaultFeatureGates = {
  [Features.PostThreadKnownLikersEnable]: true,
  [Features.FollowSortEnable]: true,
  [Features.FollowingV2Enable]: true,
  [Features.AtmosphereScreenEnable]: false,
  [Features.ShareDestinationsEnable]: true,
  [Features.PostViewCountsEnable]: true,
  [Features.PostImageEnable]: true,
  [Features.PostEditingEnable]: true,
  [Features.PostEditingNuxEnable]: true,
  [Features.WebAppQrCardEnable]: true,
  [Features.PostAtmosphereEmbedEnable]: true,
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
  if (preferences?.defaultFeatureGatesUpdateRevision === FEATURE_GATES_REVISION) {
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
