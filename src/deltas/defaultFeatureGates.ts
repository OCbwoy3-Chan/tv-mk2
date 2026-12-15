import * as persisted from '#/state/persisted'
import {Features} from '#/analytics/features/types'
import {device} from '#/storage'

const defaultFeatureGatesUpdateRevision = 'dec15-2026-1'

export const defaultFeatureGates = {
  [Features.PostThreadKnownLikersEnable]: true,
  [Features.FollowSortEnable]: true,
  [Features.FollowingV2Enable]: true,
  [Features.AtmosphereScreenEnable]: true,
  [Features.ShareDestinationsEnable]: true,
  [Features.PostViewCountsEnable]: true,
  [Features.PostImageEnable]: true,
  [Features.PostEditingEnable]: true,
  [Features.PostEditingNuxEnable]: true,
  [Features.WebAppQrCardEnable]: true,
} satisfies Partial<Record<Features, true>>

export async function applyDefaultFeatureGates() {
  const preferences = persisted.readLatest('deltasPreferences')
  if (
    preferences?.defaultFeatureGatesUpdateRevision ===
    defaultFeatureGatesUpdateRevision
  ) {
    return
  }

  device.set(['featureGateOverrides'], {
    ...defaultFeatureGates,
    ...device.get(['featureGateOverrides']),
  })
  await persisted.write('deltasPreferences', {
    ...preferences,
    defaultFeatureGatesUpdateRevision,
  })
}
