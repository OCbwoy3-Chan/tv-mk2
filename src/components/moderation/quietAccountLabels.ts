import {type ModerationCause, ModerationUI} from '@bsky/sdk/moderation'

/** Only move informational account labels. Never move warnings or post labels. */
export function splitQuietLabels(ui: ModerationUI) {
  const inline = ui.informs.filter(
    (cause): cause is Extract<ModerationCause, {type: 'label'}> =>
      cause.type === 'label' &&
      cause.target !== 'content' &&
      cause.source.type === 'labeler' &&
      cause.labelDef.severity === 'inform',
  )
  if (!inline.length) return

  const moved = new Set<ModerationCause>(inline)
  const row = new ModerationUI()
  row.informs = ui.informs.filter(cause => !moved.has(cause))
  row.alerts = ui.alerts
  row.filters = ui.filters
  row.blurs = ui.blurs
  row.noOverride = ui.noOverride
  return {inline, row}
}
