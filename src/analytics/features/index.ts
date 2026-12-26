import {MMKV} from 'react-native-mmkv'
import {setPolyfills} from '@growthbook/growthbook'
import {GrowthBook} from '@growthbook/growthbook-react'
import {type I18n} from '@lingui/core'
import {msg} from '@lingui/core/macro'

import {Features} from '#/analytics/features/types'
import {getNavigationMetadata, type Metadata} from '#/analytics/metadata'
import * as env from '#/env'

export {Features} from '#/analytics/features/types'

const CACHE = new MMKV({id: 'bsky_features_cache'})

const BETA_USER_ATTRIBUTE = 'isBetaUser'

setPolyfills({
  localStorage: {
    getItem: key => {
      return CACHE.getString(key) ?? null
    },
    setItem: (key, value) => {
      CACHE.set(key, value)
    },
  },
})

/**
 * We vary the amount of time we wait for GrowthBook to fetch feature
 * gates based on the strategy specified.
 */
export type FeatureFetchStrategy = 'prefer-low-latency' | 'prefer-fresh-gates'

export const features = new GrowthBook({
  apiHost: env.GROWTHBOOK_API_HOST,
  clientKey: env.GROWTHBOOK_CLIENT_KEY,
  enableDevMode: env.IS_INTERNAL,
})

/**
 * Kept as a resolved promise so existing startup code can await it without
 * triggering any remote GrowthBook fetches.
 */
export const init = Promise.resolve()

/**
 * Witchsky doesn't fetch gates from GrowthBook, so every feature is off
 * unless it is listed here or overridden in the feature gate settings.
 */
export const DEFAULT_FEATURE_VALUES: Partial<Record<Features, boolean>> = {
  [Features.PostViewCountsEnable]: true,
}

features.setForcedFeatures(new Map(Object.entries(DEFAULT_FEATURE_VALUES)))

export function setForcedFeatureValues(overrides?: Record<string, boolean>) {
  const next = new Map(
    Object.entries({...DEFAULT_FEATURE_VALUES, ...overrides}),
  )
  const previous = features.getForcedFeatures()
  if (
    next.size === previous.size &&
    [...next].every(([key, value]) => previous.get(key) === value)
  )
    return
  features.setForcedFeatures(next)
}

/**
 * Refresh feature gates from GrowthBook.
 */
export async function refresh(_: {strategy: FeatureFetchStrategy}) {}

export function getFeatures() {
  return features.getFeatures()
}

export function getFeatureDescription(feature: Features, i18n: I18n) {
  switch (feature) {
    case Features.AtmosphereScreenEnable:
      return {
        key: feature,
        name: i18n._(
          msg({
            message: 'Atmosphere Screen',
            comment: 'Name for a feature flag',
          }),
        ),
        description: i18n._(
          msg({
            message: 'Explore apps and activity from across the Atmosphere.',
            comment: 'Description of a feature flag (Atmosphere Screen)',
          }),
        ),
      }
    case Features.PostFeedKnownLikersEnable:
      return {
        key: feature,
        name: i18n._(
          msg({
            message: 'Social proofing on posts',
            comment: 'Name for a feature flag',
          }),
        ),
        description: i18n._(
          msg({
            message: 'Spot posts your friends and follows have liked.',
            comment: 'Description of a feature flag (Social proofing on posts)',
          }),
        ),
      }
    case Features.FollowingV2Enable:
      // Following v2 behaviour is native-only, see `isFollowingV2Eligible`
      if (env.IS_WEB) return null
      return {
        key: feature,
        name: i18n._(
          msg({
            message: 'Keep your place in the Following feed',
            comment: 'Name for a feature flag',
          }),
        ),
        description: i18n._(
          msg({
            message:
              'Save your position in the Following feed between sessions. New posts wait above you until you’re ready to view them.',
            comment:
              'Description of a feature flag (Keep your place in the Following feed)',
          }),
        ),
      }
    case Features.PostViewCountsEnable:
      return {
        key: feature,
        name: i18n._(
          msg({
            message: 'Post view counts',
            comment: 'Name for a feature flag',
          }),
        ),
        description: i18n._(
          msg({
            message:
              'See how often your posts were seen. No one else can see this number and it can be disabled from your content and media settings.',
            comment: 'Description of a feature flag (Post view counts)',
          }),
        ),
      }
    case Features.WebListVirtualizationEnable:
      // Only the web List is affected; native lists are already virtualized
      if (!env.IS_WEB) return null
      return {
        key: feature,
        name: i18n._(
          msg({
            message: 'Feed rendering improvements',
            comment: 'Name for a feature flag',
          }),
        ),
        description: i18n._(
          msg({
            message:
              'Feeds and lists keep only nearby posts in the page, so performance stays steady however far you scroll.',
            comment:
              'Description of a feature flag (Feed rendering improvements)',
          }),
        ),
      }
    case Features.NativeMenusEnable:
      // Web always renders `InlineMenu` as a dropdown
      if (env.IS_WEB) return null
      return {
        key: feature,
        name: i18n._(
          msg({
            message: 'Native menus',
            comment: 'Name for a feature flag',
          }),
        ),
        description: i18n._(
          msg({
            message:
              'Some menus open as your phone’s own menus, right next to the button you tapped, instead of sliding up from the bottom of the screen.',
            comment: 'Description of a feature flag (Native menus)',
          }),
        ),
      }
    default:
      return null
  }
}

/**
 * Walks a GrowthBook condition tree to determine whether it targets the given
 * attribute. Conditions can nest via the logical operators `$and`, `$or`,
 * `$nor` (arrays of sub-conditions) and `$not` (a single sub-condition), so a
 * flat scan of the top-level keys would miss e.g.
 * `{$and: [{isBetaUser: true}, ...]}`. Dot-notation access (e.g.
 * `isBetaUser.foo`) counts as targeting the attribute as well.
 */
function conditionTargetsAttribute(
  condition: unknown,
  attribute: string,
): boolean {
  if (!condition || typeof condition !== 'object') return false

  for (const [key, value] of Object.entries(condition)) {
    if (key === attribute || key.startsWith(`${attribute}.`)) return true

    if (key === '$and' || key === '$or' || key === '$nor') {
      if (
        Array.isArray(value) &&
        value.some(sub => conditionTargetsAttribute(sub, attribute))
      ) {
        return true
      }
    } else if (key === '$not') {
      if (conditionTargetsAttribute(value, attribute)) return true
    }
  }

  return false
}

export function getTargetedFeatures(i18n: I18n) {
  const allFeatures = features.getFeatures()
  const targetedFeatures: {key: Features; name: string; description: string}[] =
    []
  for (const [featureKey, feature] of Object.entries(allFeatures)) {
    // Check if the feature contains any rules
    if (!feature.rules) continue

    // Determine if any rule targets the beta user attribute
    const hasTargeting = feature.rules.some(rule =>
      conditionTargetsAttribute(rule.condition, BETA_USER_ATTRIBUTE),
    )

    if (hasTargeting) {
      const featureName = getFeatureDescription(featureKey as Features, i18n)
      if (featureName) {
        targetedFeatures.push(featureName)
      }
    }
  }

  return targetedFeatures
}

/**
 * Whether `feature` is on for the current user because they opted in to beta
 * features, i.e. the rule GrowthBook matched for them targets the beta user
 * attribute, as the features listed on the Beta features screen do.
 */
export function isOnForBetaUser(feature: Features): boolean {
  const result = features.evalFeature(feature)
  if (!result.on || !result.ruleId) return false
  const rules = features.getFeatures()[feature]?.rules
  const rule = rules?.find(({id}) => id === result.ruleId)
  return conditionTargetsAttribute(rule?.condition, BETA_USER_ATTRIBUTE)
}

/**
 * Converts our metadata into GrowthBook attributes and sets them. GrowthBook
 * attributes are manually configured in the GrowthBook dashboard. So these
 * values need to match exactly. Therefore, let's add them here manually to and
 * not spread them to avoid mistakes.
 *
 * Analytics session IDs are event metadata only, not feature targeting or
 * experiment bucketing inputs. They are intentionally excluded from GrowthBook
 * attributes, so session rotation does not require feature reevaluation.
 */
export function setAttributes({
  base,
  geolocation,
  session,
  preferences,
}: Metadata) {
  void features.setAttributes({
    deviceId: base.deviceId,
    platform: base.platform,
    appVersion: base.appVersion,
    countryCode: geolocation.countryCode,
    regionCode: geolocation.regionCode,
    did: session?.did,
    isBskyPds: session?.isBskyPds,
    appLanguage: preferences?.appLanguage,
    contentLanguages: preferences?.contentLanguages,
    currentScreen: getNavigationMetadata()?.currentScreen,
    isBetaUser: base.isBetaUser,
  })
}
