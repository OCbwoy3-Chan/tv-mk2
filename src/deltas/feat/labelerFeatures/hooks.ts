import {type ModerationCause} from '@bsky/sdk/moderation'

import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {usePostThreadContext} from '#/state/queries/usePostThread/context'
import {useDeltasPreferences} from '#/deltas/preferences'
import {type com} from '#/lexicons'
import {resolveConfiguration, UNLABELED} from './config'
import {isProtectedLabel, isVisible} from './moderation'

type Label = com.atproto.label.defs.Label

export function usePostLabelContext(): 'feed' | 'thread' {
  return usePostThreadContext() ? 'thread' : 'feed'
}

export function useLabelPresentation(context?: 'account' | 'feed' | 'thread') {
  const postContext = usePostLabelContext()
  const {labelerFeatures} = useDeltasPreferences()
  const opts = useModerationOpts()
  function visible(label: Label) {
    if (!labelerFeatures[label.src]) return true
    if (!opts?.prefs.labelers.some(l => l.did === label.src)) return true
    if (isProtectedLabel(opts, label.src, label.val)) return true
    return isVisible(resolveConfiguration(labelerFeatures, label.src, label.val), context ?? postContext)
  }
  return {
    visible,
    visibleCause: (cause: ModerationCause) =>
      cause.type !== 'label' || cause.setting === 'hide' || cause.noOverride ||
      cause.labelDef.severity === 'alert' ||
      visible(cause.label),
  }
}

export function useMdniBadge(labels: Label[] | undefined) {
  const {labelerFeatures} = useDeltasPreferences()
  const opts = useModerationOpts()
  return !!labels?.some(label => {
    if (!labelerFeatures[label.src] && label.src !== UNLABELED) return false
    if (label.neg || (label.exp && Date.parse(label.exp) <= Date.now()) ||
      !opts?.prefs.labelers.some(l => l.did === label.src)) return false
    const config = resolveConfiguration(labelerFeatures, label.src, label.val)
    return config.customBehavior && config.rules?.some(rule => rule.type === 'mdni')
  })
}
