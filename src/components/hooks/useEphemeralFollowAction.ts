import {useCallback} from 'react'
import {useLingui} from '@lingui/react/macro'

import {sanitizeDisplayName} from '#/lib/strings/display-names'
import {logger} from '#/logger'
import {type Shadow} from '#/state/cache/types'
import {type SessionAccount} from '#/state/session'
import {type FollowActionType} from '#/components/dialogs/FollowConfirmationDialog'
import * as Toast from '#/components/Toast'
import {type Metrics} from '#/analytics/metrics'
import type * as bsky from '#/types/bsky'
import {useEphemeralAccountError} from './useEphemeralAccountError'
import {useEphemeralUndoToast} from './useEphemeralUndoToast'
import {useRunWithEphemeralAgent} from './useRunWithEphemeralAgent'

export function useEphemeralFollowAction({
  profile,
  logContext: _logContext,
  onFollow,
  onUnfollow,
}: {
  profile: Shadow<bsky.profile.AnyProfileView>
  logContext: Metrics['profile:follow']['logContext'] &
    Metrics['profile:unfollow']['logContext']
  onFollow?: () => void
  onUnfollow?: () => void
}) {
  const {t: l} = useLingui()
  const runWithEphemeralAgent = useRunWithEphemeralAgent()
  const showEphemeralError = useEphemeralAccountError()
  const showUndo = useEphemeralUndoToast()

  return useCallback(
    async function perform(account: SessionAccount) {
      try {
        const result = await runWithEphemeralAgent(account, async agent => {
          const res = await agent.getProfile({actor: profile.did})
          const followingUri = res.data.viewer?.following

          if (followingUri) {
            await agent.deleteFollow(followingUri)
            return undefined
          }

          return agent.follow(profile.did)
        })

        if (result) {
          onFollow?.()
          showUndo(
            l`Following ${sanitizeDisplayName(
              profile.displayName || profile.handle,
            )} as @${account.handle}`,
            account,
            async agent => {
              await agent.deleteFollow(result.uri)
              onUnfollow?.()
            },
          )
        } else {
          onUnfollow?.()
          Toast.show(
            l`No longer following ${sanitizeDisplayName(
              profile.displayName || profile.handle,
            )} as @${account.handle}`,
          )
        }
      } catch (e) {
        logger.error('useEphemeralFollowAction: failed to toggle follow', {
          message: String(e),
          targetDid: profile.did,
          accountDid: account.did,
        })
        showEphemeralError(e, account, perform)
      }
    },
    [
      l,
      onFollow,
      onUnfollow,
      profile,
      runWithEphemeralAgent,
      showEphemeralError,
      showUndo,
    ],
  )
}

export function useEphemeralFollowIntent({
  profile,
  onAuthenticated,
}: {
  profile: Shadow<bsky.profile.AnyProfileView>
  onAuthenticated: (account: SessionAccount) => Promise<unknown>
}) {
  const runWithEphemeralAgent = useRunWithEphemeralAgent()
  const showEphemeralError = useEphemeralAccountError()

  return useCallback(
    async (account: SessionAccount): Promise<FollowActionType | undefined> => {
      try {
        const isFollowing = await runWithEphemeralAgent(
          account,
          async agent => {
            const res = await agent.getProfile({actor: profile.did})
            return Boolean(res.data.viewer?.following)
          },
        )

        return isFollowing ? 'unfollow' : 'follow'
      } catch (e) {
        logger.error('useEphemeralFollowIntent: failed to load follow state', {
          message: String(e),
          targetDid: profile.did,
          accountDid: account.did,
        })
        showEphemeralError(e, account, onAuthenticated)
        return undefined
      }
    },
    [profile, onAuthenticated, runWithEphemeralAgent, showEphemeralError],
  )
}
