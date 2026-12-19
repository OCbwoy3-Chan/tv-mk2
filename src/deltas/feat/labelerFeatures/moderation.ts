import {
  type InterpretedLabelValueDefinition,
  interpretLabelValueDefinition,
  LABELS,
  type LabelPreference,
  type ModerationBehavior,
  type ModerationOpts,
} from '@bsky/sdk/moderation'

import {type Configuration, type LabelerFeatures, resolveConfiguration, type Rule} from './config'

export function canCustomize(def: InterpretedLabelValueDefinition) {
  return def.configurable && !!def.definedBy && !(def.identifier in LABELS) &&
    !def.flags.some(flag => flag === 'adult' || flag === 'no-override' || flag === 'unauthed')
}

export function defaultRules(def: InterpretedLabelValueDefinition, pref: LabelPreference): Rule[] {
  if (pref === 'ignore') return []
  const rules: Rule[] = []
  if (pref === 'hide') rules.push({type: 'filter', value: 'hide'})
  else if (def.severity === 'alert') rules.push({type: 'filter', value: 'warn'})
  if (def.blurs === 'media') rules.push({type: 'blur', value: 'media'})
  if (def.blurs === 'content') rules.push({type: 'blur', value: 'content'})
  return rules
}

function mergeBehavior(left: ModerationBehavior = {}, right: ModerationBehavior = {}): ModerationBehavior {
  const result = {...left, ...right}
  for (const key of Object.keys(left) as (keyof ModerationBehavior)[]) {
    if (left[key] === 'blur') Object.assign(result, {[key]: 'blur'})
  }
  return result
}

export function applyLabelerFeatures(opts: ModerationOpts, features: LabelerFeatures): ModerationOpts {
  const labelDefs = {...opts.labelDefs}
  const labelers = opts.prefs.labelers.map(labeler => {
    const labels = {...labeler.labels}
    const defs = labelDefs[labeler.did]
    if (!defs || !features[labeler.did]) return labeler
    labelDefs[labeler.did] = defs.map(def => {
      const config = resolveConfiguration(features, labeler.did, def.identifier)
      // Built-in badge behavior does not change the label's moderation setting.
      const entry = features[labeler.did]
      const explicitRules = entry.labels?.[def.identifier]?.enabled && entry.labels[def.identifier].rules !== undefined ||
        entry.wide?.enabled && entry.wide.rules !== undefined
      if (!canCustomize(def) || !config.customBehavior || !config.rules || !explicitRules) return def
      const rules = config.rules
      if (rules.length && rules.every(rule =>
        rule.type === 'revokeVerification' || rule.type === 'verifyUser'
      )) return def
      const hide = rules.some(rule => rule.type === 'filter' && rule.value === 'hide')
      const warn = rules.some(rule => rule.type === 'filter' && rule.value === 'warn')
      const media = rules.some(rule => rule.type === 'blur' && rule.value === 'media')
      const content = rules.some(rule => rule.type === 'blur' && rule.value === 'content')
      const severity = hide || warn ? 'alert' : 'none'
      const next = interpretLabelValueDefinition({...def, severity, blurs: content ? 'content' : media ? 'media' : 'none'}, def.definedBy)
      if (content) {
        next.behaviors.account = {...next.behaviors.account, contentView: 'blur', profileView: 'blur'}
        next.behaviors.content = {...next.behaviors.content, contentView: 'blur'}
        next.behaviors.profile = {...next.behaviors.profile, profileView: 'blur'}
      }
      if (media && content) {
        const mediaDef = interpretLabelValueDefinition({...def, severity, blurs: 'media'}, def.definedBy)
        next.behaviors = {
          account: mergeBehavior(mediaDef.behaviors.account, next.behaviors.account),
          profile: mergeBehavior(mediaDef.behaviors.profile, next.behaviors.profile),
          content: mergeBehavior(mediaDef.behaviors.content, next.behaviors.content),
        }
      }
      if (media) next.behaviors.account = {...next.behaviors.account, contentMedia: 'blur'}
      labels[def.identifier] = hide ? 'hide' : warn || media || content ? 'warn' : 'ignore'
      return {...next, flags: def.flags}
    })
    return {...labeler, labels}
  })
  return {...opts, labelDefs, prefs: {...opts.prefs, labelers}}
}

export function isProtectedLabel(opts: ModerationOpts | undefined, src: string, val: string) {
  const def = opts?.labelDefs?.[src]?.find(d => d.identifier === val) ??
    LABELS[val as keyof typeof LABELS]
  return val.startsWith('!') || !!def && (!def.configurable || def.flags.some(flag => flag === 'adult' || flag === 'no-override' || flag === 'unauthed'))
}

export function isVisible(config: Configuration, context: 'account' | 'feed' | 'thread') {
  return context === 'account' ? config.show !== false :
    context === 'feed' ? config.showInFeed !== false : config.showInThread !== false
}
