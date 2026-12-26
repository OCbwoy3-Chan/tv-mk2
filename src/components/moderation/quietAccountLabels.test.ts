import {type ModerationCause, ModerationUI} from '@bsky/sdk/moderation'

import {splitQuietLabels} from './quietAccountLabels'

it('moves only informational labeler notices and preserves moderation gates', () => {
  const info = {
    type: 'label',
    target: 'account',
    source: {type: 'labeler'},
    labelDef: {severity: 'inform'},
  } as const
  const ui = new ModerationUI()
  ui.informs = [
    info,
    {...info, target: 'profile'},
    {...info, target: 'content'},
    {...info, source: {type: 'user'}},
    {type: 'muted'},
  ] as ModerationCause[]
  ui.alerts = [{...info, labelDef: {severity: 'alert'}}] as ModerationCause[]
  ui.blurs = ui.alerts
  ui.noOverride = true
  const split = splitQuietLabels(ui)!
  expect(split.inline).toEqual(ui.informs.slice(0, 2))
  expect(split.row.informs).toEqual(ui.informs.slice(2))
  expect(split.row.alerts).toEqual(ui.alerts)
  expect(split.row.blurs).toBe(ui.blurs)
  expect(split.row.noOverride).toBe(true)
  expect(splitQuietLabels(split.row)).toBeUndefined()
})
