import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {usePreferencesQuery} from '#/state/queries/preferences'
import {type VerificationBadge, verificationBadges} from '#/components/verification/badges'
import {useDeltasPreferences} from '#/deltas/preferences'
import type * as bsky from '#/types/bsky'
import {resolveConfiguration} from './config'

export type LocalVerification = {
  issuer: string
  sources: {did: string; label: string}[]
}

/** Verification rules only affect presentation. Local entries never become SDK verification records. */
export function useVerificationPresentation<V extends bsky.profile.AnyProfileView>(
  profile: V | undefined,
) {
  const {labelerFeatures} = useDeltasPreferences()
  const opts = useModerationOpts()
  const preferences = usePreferencesQuery()
  const revoked = new Set<string>()
  const local = new Map<string, LocalVerification>()
  let revokeAll = false

  for (const label of profile?.labels ?? []) {
    if (
      !labelerFeatures[label.src] ||
      !opts?.prefs.labelers.some(labeler => labeler.did === label.src) ||
      label.neg ||
      (label.exp && Date.parse(label.exp) <= Date.now()) ||
      (label.uri !== profile?.did && label.uri !== `at://${profile?.did}/app.bsky.actor.profile/self`)
    ) continue

    const config = resolveConfiguration(labelerFeatures, label.src, label.val)
    if (!config.enabled || !config.customBehavior) continue
    for (const rule of config.rules ?? []) {
      if (rule.type === 'revokeVerification') {
        if (rule.mode === 'all') revokeAll = true
        else for (const did of rule.verifiers) revoked.add(did)
      } else if (rule.type === 'verifyUser') {
        const issuer = rule.mode === 'labeler' ? label.src : rule.verifier
        if (!issuer) continue
        const entry = local.get(issuer) ?? {issuer, sources: []}
        if (!entry.sources.some(source => source.did === label.src && source.label === label.val)) {
          entry.sources.push({did: label.src, label: label.val})
        }
        local.set(issuer, entry)
      }
    }
  }

  const original = profile?.verification
  const verifications = original?.verifications.filter(v => !revokeAll && !revoked.has(v.issuer))
  const removed = !!original && (revokeAll || verifications?.length !== original.verifications.length)
  const genuineProfile = profile && original && removed
    ? {
        ...profile,
        verification: {
          ...original,
          verifications: verifications ?? [],
          verifiedStatus: revokeAll
            ? 'none' as const
            : original.verifications.some(v => v.isValid && revoked.has(v.issuer))
              ? verifications?.some(v => v.isValid) ? 'valid' as const :
                verifications?.length ? 'invalid' as const : 'none' as const
              : original.verifiedStatus,
          trustedVerifierStatus: revokeAll ? 'none' as const : original.trustedVerifierStatus,
        },
      }
    : profile

  const genuineIssuers = new Set(verifications?.filter(v => v.isValid).map(v => v.issuer))
  const localVerifications = Array.from(local.values())
    .filter(entry => !revokeAll && !revoked.has(entry.issuer) && !genuineIssuers.has(entry.issuer))
    .sort((a, b) => a.issuer.localeCompare(b.issuer))
  const showLocal = !preferences.data?.verificationPrefs?.hideBadges && localVerifications.length > 0

  return {
    genuineProfile,
    localVerifications,
    showLocal,
    removed,
  }
}

export function presentationBadges(
  profile: bsky.profile.AnyProfileView,
  perVerifier: boolean,
  showGenuine: boolean,
  local: LocalVerification[],
  showLocal: boolean,
): VerificationBadge[] {
  const badges = showGenuine ? verificationBadges(profile, perVerifier) : []
  if (showLocal) {
    if (perVerifier) {
      for (const entry of local) {
        if (!badges.some(badge => badge.kind === 'verification' && badge.issuer === entry.issuer)) {
          badges.push({kind: 'verification', issuer: entry.issuer})
        }
      }
    } else if (!badges.some(badge => badge.kind === 'verification')) {
      badges.push({kind: 'verification'})
    }
  }
  return badges
}
