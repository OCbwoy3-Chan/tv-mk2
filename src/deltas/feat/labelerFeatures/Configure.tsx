import {View} from 'react-native'
import {
  type InterpretedLabelValueDefinition,
  type LabelPreference,
} from '@bsky/sdk/moderation'
import {Trans, useLingui} from '@lingui/react/macro'

import {useModerationOpts} from '#/state/preferences/moderation-opts'
import * as SettingsList from '#/screens/Settings/components/SettingsList'
import {atoms as a, useTheme, web} from '#/alf'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import * as Toggle from '#/components/forms/Toggle'
import {ChevronBottom_Stroke2_Corner0_Rounded as ChevronDown} from '#/components/icons/Chevron'
import {CircleBanSign_Stroke2_Corner0_Rounded as RevokeIcon} from '#/components/icons/CircleBanSign'
import {CircleCheck_Stroke2_Corner0_Rounded as VerifyIcon} from '#/components/icons/CircleCheck'
import {DotGrid3x1_Stroke2_Corner0_Rounded as Ellipsis} from '#/components/icons/DotGrid'
import {EyeSlash_Stroke2_Corner0_Rounded as BlurIcon} from '#/components/icons/Eye'
import {Filter_Stroke2_Corner0_Rounded as FilterIcon} from '#/components/icons/Filter'
import {PlusLarge_Stroke2_Corner0_Rounded as Plus} from '#/components/icons/Plus'
import {SettingsGear2_Stroke2_Corner0_Rounded as Cog} from '#/components/icons/Settings'
import {Shield_Stroke2_Corner0_Rounded as Shield} from '#/components/icons/Shield'
import {Trash_Stroke2_Corner0_Rounded as Trash} from '#/components/icons/Trash'
import {Warning_Stroke2_Corner0_Rounded as Warning} from '#/components/icons/Warning'
import * as Menu from '#/components/Menu'
import {H2, Text} from '#/components/Typography'
import {
  useDeltasPreferences,
  useSetDeltasPreference,
} from '#/deltas/preferences'
import {
  type Configuration,
  resolveConfiguration,
  type Rule,
  UNLABELED,
} from './config'
import {canCustomize, defaultRules} from './moderation'
import {VerifierPicker} from './VerifierPicker'

function FeatureIndicators({
  did,
  identifier,
}: {
  did: string
  identifier?: string
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const {labelerFeatures} = useDeltasPreferences()
  const opts = useModerationOpts()
  const entry = labelerFeatures[did]
  const config = identifier ? entry?.labels?.[identifier] : entry?.wide

  if (
    !config?.enabled ||
    !opts?.prefs.labelers.some(labeler => labeler.did === did)
  ) {
    return null
  }

  // Only the scope's own rules can contribute indicators. The inherited
  // custom behavior switch can still activate an explicitly saved rule list.
  const rules = resolveConfiguration(labelerFeatures, did, identifier)
    .customBehavior
    ? (config.rules ?? [])
    : []
  const hidden = [
    config.show === false && l`Hidden on profiles`,
    config.showInFeed === false && l`Hidden in feeds`,
    config.showInThread === false && l`Hidden in threads`,
    rules.some(rule => rule.type === 'blur' && rule.value === 'media') &&
      l`Blur media`,
    rules.some(rule => rule.type === 'blur' && rule.value === 'content') &&
      l`Blur content`,
  ]
    .filter(Boolean)
    .join(', ')
  const indicators = [
    {label: hidden, icon: <BlurIcon size="sm" fill={t.palette.primary_500} />},
    {
      label: rules.some(rule => rule.type === 'filter' && rule.value === 'hide')
        ? l`Filter: Hide`
        : '',
      icon: <FilterIcon size="sm" fill={t.palette.primary_500} />,
    },
    {
      label: rules.some(rule => rule.type === 'filter' && rule.value === 'warn')
        ? l`Filter: Warn`
        : '',
      icon: <Warning size="sm" fill={t.palette.primary_500} />,
    },
    {
      label: rules.some(rule => rule.type === 'mdni') ? l`Add MDNI badge` : '',
      icon: <Text emoji accessible={false}>🔞</Text>,
    },
    {
      label: rules.some(rule => rule.type === 'revokeVerification') ? l`Revoke verification` : '',
      icon: <RevokeIcon size="sm" fill={t.palette.primary_500} />,
    },
    {
      label: rules.some(rule => rule.type === 'verifyUser') ? l`Verify user locally` : '',
      icon: <VerifyIcon size="sm" fill={t.palette.primary_500} />,
    },
  ]

  return indicators
    .filter(indicator => indicator.label)
    .map(indicator => (
      <View
        key={indicator.label}
        accessible
        accessibilityRole="image"
        accessibilityLabel={indicator.label}
        accessibilityHint={l`Configured at this scope`}>
        {indicator.icon}
      </View>
    ))
}

export function ConfigureLabelerFeatures({
  did,
  name,
  definition,
  preference,
}: {
  did: string
  name: string
  definition?: InterpretedLabelValueDefinition
  preference?: LabelPreference
}) {
  const {t: l} = useLingui()
  const control = Dialog.useDialogControl()
  const identifier = definition?.identifier

  return (
    <>
      <View
        style={[a.flex_row, a.flex_shrink_0, a.align_center, a.gap_xs, a.self_start]}>
        {identifier && <FeatureIndicators did={did} identifier={identifier} />}
        <Button
          label={
            identifier
              ? l`Configure features for ${name}`
              : l`Configure labeler features`
          }
          color="secondary"
          size="small"
          variant="solid"
          shape={identifier ? 'round' : 'default'}
          onPress={() => control.open()}>
          <ButtonIcon icon={Cog} />
          {!identifier && (
            <ButtonText>
              <Trans>Configure</Trans>
            </ButtonText>
          )}
        </Button>
        {!identifier && <FeatureIndicators did={did} />}
      </View>
      <Dialog.Outer control={control}>
        <Dialog.Handle />
        <Dialog.ScrollableInner
          label={l`Labeler features for ${name}`}
          style={web({maxWidth: 440})}>
          <ConfigurationEditor
            did={did}
            name={name}
            definition={definition}
            preference={preference}
          />
          <Dialog.Close />
        </Dialog.ScrollableInner>
      </Dialog.Outer>
    </>
  )
}

function ConfigurationEditor({
  did,
  name,
  definition,
  preference,
}: {
  did: string
  name: string
  definition?: InterpretedLabelValueDefinition
  preference?: LabelPreference
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const {labelerFeatures} = useDeltasPreferences()
  const setPreference = useSetDeltasPreference()
  const identifier = definition?.identifier
  const entry = labelerFeatures[did] ?? {}
  const saved = (identifier ? entry.labels?.[identifier] : entry.wide) ?? {}
  const enabled = saved.enabled ?? false
  const resolved = resolveConfiguration(
    {
      ...labelerFeatures,
      [did]: identifier
        ? {
            ...entry,
            labels: {
              ...entry.labels,
              [identifier]: {...saved, enabled: true},
            },
          }
        : {...entry, wide: {...saved, enabled: true}},
    },
    did,
    identifier,
  )

  function save(config: Configuration) {
    setPreference('labelerFeatures', {
      ...labelerFeatures,
      [did]: identifier
        ? {...entry, labels: {...entry.labels, [identifier]: config}}
        : {...entry, wide: config},
    })
  }

  const baseRules = definition
    ? defaultRules(definition, preference ?? definition.defaultSetting)
    : []
  const inheritedPreset =
    identifier === 'mdni' &&
    did === UNLABELED &&
    saved.rules === undefined &&
    (!entry.wide?.enabled || entry.wide.rules === undefined)
  const rules =
    inheritedPreset && resolved.rules
      ? [...baseRules, ...resolved.rules]
      : (resolved.rules ?? baseRules)
  const eligible = !definition || canCustomize(definition)

  function updateRules(next: Rule[]) {
    save({...saved, rules: next})
  }

  const visibilityFields = [
    {key: 'show', label: l`Show on profiles`, description: l`Include labels in account label lists and counts.`},
    {key: 'showInFeed', label: l`Show in feeds`, description: l`Display labels alongside posts in feeds.`},
    {key: 'showInThread', label: l`Show in threads`, description: l`Display labels alongside posts in threads.`},
  ] as const

  const behaviorTypes = {
    filter: {rule: {type: 'filter', value: 'hide'}, name: l`Filter`, icon: FilterIcon},
    blur: {rule: {type: 'blur', value: 'media'}, name: l`Blur`, icon: BlurIcon},
    mdni: {rule: {type: 'mdni'}, name: l`Add MDNI badge`, icon: Shield},
    revokeVerification: {
      rule: {type: 'revokeVerification', mode: 'all', verifiers: []},
      name: l`Revoke verification`,
      icon: RevokeIcon,
    },
    verifyUser: {
      rule: {type: 'verifyUser', mode: 'labeler'},
      name: l`Verify user`,
      icon: VerifyIcon,
    },
  } satisfies Record<Rule['type'], {rule: Rule; name: string; icon: typeof FilterIcon}>

  const resetLabel = identifier ? l`Reset to inherited` : l`Reset to default`
  function settingStatus(value: boolean | undefined) {
    return value !== undefined ? l`Explicit` : identifier ? l`Inherited` : undefined
  }

  return (
    <View>
      <View style={[a.gap_xs, a.pb_md, a.pr_3xl]}>
        <H2 style={[a.text_xl, a.font_bold]}>
          <Trans>Labeler features</Trans>
        </H2>
        <Text emoji style={[a.text_md, t.atoms.text_contrast_medium]}>
          {name}
        </Text>
      </View>

      <SettingSwitch
        name="enabled"
        label={l`Enable labeler features`}
        description={
          enabled
            ? l`Use this configuration`
            : identifier
              ? l`Use inherited behavior`
              : l`Use default behavior`
        }
        value={enabled}
        onChange={value => save({...saved, enabled: value})}
      />

      <SettingsList.Divider />
      <Text style={[a.text_md, a.font_semi_bold, a.pt_xs, a.pb_xs]}>
        <Trans>Label visibility</Trans>
      </Text>
      {visibilityFields.map(({key, label, description}) => (
        <SettingSwitch
          key={key}
          name={key}
          label={label}
          description={description}
          status={settingStatus(saved[key])}
          value={resolved[key] ?? true}
          disabled={!enabled}
          onChange={value => save({...saved, [key]: value})}
        />
      ))}

      <SettingsList.Divider />
      <Text style={[a.text_md, a.font_semi_bold, a.pt_xs, a.pb_xs]}>
        <Trans>Behavior</Trans>
      </Text>
      <SettingSwitch
        name="customBehavior"
        label={l`Custom behavior`}
        description={l`Apply the behavior rules below to labeled accounts and content.`}
        status={settingStatus(saved.customBehavior)}
        value={resolved.customBehavior ?? false}
        disabled={!enabled}
        onChange={value => save({...saved, customBehavior: value})}
      />

      {resolved.customBehavior && (
        <View style={[a.gap_xs, a.pb_sm]}>
          <Text style={[a.text_sm, t.atoms.text_contrast_medium, a.leading_snug]}>
            {!eligible
              ? l`Required moderation cannot be changed.`
              : saved.rules === undefined && identifier
                ? l`Inherits behaviors until edited.`
                : resolved.rules === null
                  ? l`Uses each label’s existing moderation behavior.`
                  : rules.length === 0
                    ? l`No custom behaviors`
                    : l`Custom behaviors`}
          </Text>

          {rules.map((rule, index) => (
            <BehaviorRow
              key={index}
              rule={rule}
              disabled={!enabled}
              onChange={next =>
                updateRules(rules.map((item, i) => (i === index ? next : item)))
              }
              onRemove={() => updateRules(rules.filter((_, i) => i !== index))}
              name={behaviorTypes[rule.type].name}
              icon={behaviorTypes[rule.type].icon}
            />
          ))}

          {enabled ? (
            <Menu.Root>
              <Menu.Trigger label={l`Add behavior`}>
                {({props}) => (
                  <Button
                    {...props}
                    label={l`Add behavior`}
                    color="primary"
                    variant="ghost"
                    shape="rectangular"
                    size="small"
                    style={[a.self_start, a.px_0]}>
                    <ButtonIcon icon={Plus} position="left" />
                    <ButtonText>
                      <Trans>Add behavior</Trans>
                    </ButtonText>
                  </Button>
                )}
              </Menu.Trigger>
              <Menu.Outer>
                <Menu.Group>
                  {Object.values(behaviorTypes)
                    .filter(type => eligible || (type.rule.type !== 'filter' && type.rule.type !== 'blur'))
                    .map(type => (
                      <Menu.Item
                        key={type.rule.type}
                        label={type.name}
                        onPress={() => updateRules([...rules, type.rule])}>
                        <Menu.ItemIcon icon={type.icon} position="left" />
                        <Menu.ItemText>{type.name}</Menu.ItemText>
                      </Menu.Item>
                    ))}
                </Menu.Group>
              </Menu.Outer>
            </Menu.Root>
          ) : (
            <Button
              label={l`Add behavior`}
              color="secondary"
              size="small"
              variant="ghost"
              disabled
              style={a.self_start}>
              <ButtonIcon icon={Plus} position="left" />
              <ButtonText>
                <Trans>Add behavior</Trans>
              </ButtonText>
            </Button>
          )}
        </View>
      )}

      <SettingsList.Divider />
      <View style={[a.flex_row, a.justify_end]}>
        <Menu.Root>
          <Menu.Trigger label={l`Reset options`}>
            {({props}) => (
              <Button
                {...props}
                label={l`Reset options`}
                color="secondary"
                size="small"
                variant="ghost"
                shape="rectangular">
                <ButtonText>
                  <Trans>Reset options</Trans>
                </ButtonText>
                <ButtonIcon icon={ChevronDown} position="right" />
              </Button>
            )}
          </Menu.Trigger>
          <Menu.Outer>
            <Menu.Group>
              <Menu.Item
                label={l`Restore default behavior`}
                onPress={() => save({...saved, rules: null})}>
                <Menu.ItemText>
                  <Trans>Restore default behavior</Trans>
                </Menu.ItemText>
              </Menu.Item>
              {identifier && (
                <Menu.Item
                  label={l`Inherit rules`}
                  onPress={() => {
                    const {rules: _, ...rest} = saved
                    save(rest)
                  }}>
                  <Menu.ItemText>
                    <Trans>Inherit rules</Trans>
                  </Menu.ItemText>
                </Menu.Item>
              )}
              <Menu.Item label={resetLabel} onPress={() => save({})}>
                <Menu.ItemText>{resetLabel}</Menu.ItemText>
              </Menu.Item>
            </Menu.Group>
          </Menu.Outer>
        </Menu.Root>
      </View>
    </View>
  )
}

function SettingSwitch({
  name,
  label,
  description,
  status,
  value,
  disabled,
  onChange,
}: {
  name: string
  label: string
  description: string
  status?: string
  value: boolean
  disabled?: boolean
  onChange: (value: boolean) => void
}) {
  const t = useTheme()
  return (
    <Toggle.Item
      name={name}
      label={label}
      value={value}
      disabled={disabled}
      onChange={onChange}>
      <SettingsList.Item style={[a.px_0, a.py_xs]}>
        <View style={[a.flex_1, a.gap_2xs]}>
          <View style={[a.flex_row, a.flex_wrap, a.align_center, a.gap_xs]}>
            <Text style={[a.text_md, disabled && t.atoms.text_contrast_medium]}>
              {label}
            </Text>
            {status && <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>{status}</Text>}
          </View>
          <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
            {description}
          </Text>
        </View>
        <Toggle.Switch />
      </SettingsList.Item>
    </Toggle.Item>
  )
}

function BehaviorRow({
  rule,
  name,
  icon,
  disabled,
  onChange,
  onRemove,
}: {
  rule: Rule
  name: string
  icon: typeof FilterIcon
  disabled: boolean
  onChange: (rule: Rule) => void
  onRemove: () => void
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const options: {rule: Rule; label: string}[] =
    rule.type === 'filter'
      ? [
          {rule: {type: 'filter', value: 'hide'}, label: l`Hide`},
          {rule: {type: 'filter', value: 'warn'}, label: l`Warn`},
        ]
      : rule.type === 'blur'
        ? [
            {rule: {type: 'blur', value: 'media'}, label: l`Media`},
            {rule: {type: 'blur', value: 'content'}, label: l`Content`},
          ]
        : rule.type === 'revokeVerification'
          ? [
              {rule: {...rule, mode: 'all'}, label: l`All verifiers`},
              {rule: {...rule, mode: 'specific'}, label: l`Specific verifiers`},
            ]
          : rule.type === 'verifyUser'
            ? [
                {rule: {...rule, mode: 'labeler'}, label: l`As labeler`},
                {rule: {...rule, mode: 'specific'}, label: l`As specific verifier`},
              ]
            : []
  const current = options.find(option =>
    'value' in option.rule && 'value' in rule
      ? option.rule.value === rule.value
      : 'mode' in option.rule && 'mode' in rule && option.rule.mode === rule.mode,
  )

  return (
    <View style={[a.border_b, t.atoms.border_contrast_low]}>
    <SettingsList.Item style={[a.px_0, a.py_xs]}>
      <SettingsList.ItemIcon
        icon={icon}
        size="md"
        color={disabled ? t.atoms.text_contrast_medium.color : undefined}
      />
      <Text
        style={[
          a.flex_1,
          a.text_md,
          disabled && t.atoms.text_contrast_medium,
        ]}>
        {name}
      </Text>
      {current &&
        (disabled ? (
          <Text style={t.atoms.text_contrast_medium}>{current.label}</Text>
        ) : (
          <Menu.Root>
            <Menu.Trigger label={l`${name}: ${current.label}`}>
              {({props}) => (
                <Button
                  {...props}
                  label={l`${name}: ${current.label}`}
                  color="secondary"
                  size="small"
                  shape="rectangular"
                  variant="ghost">
                  <ButtonText>{current.label}</ButtonText>
                  <ButtonIcon icon={ChevronDown} position="right" size="xs" />
                </Button>
              )}
            </Menu.Trigger>
            <Menu.Outer>
              <Menu.Group>
                {options.map(option => (
                  <Menu.Item
                    key={option.label}
                    label={option.label}
                    onPress={() => onChange(option.rule)}>
                    <Menu.ItemRadio selected={current === option} />
                    <Menu.ItemText>{option.label}</Menu.ItemText>
                  </Menu.Item>
                ))}
              </Menu.Group>
            </Menu.Outer>
          </Menu.Root>
        ))}
      {rule.type === 'mdni' && <Text emoji>🔞</Text>}
      {!disabled ? (
        <Menu.Root>
          <Menu.Trigger label={l`Options for ${name}`}>
            {({props}) => (
              <Button
                {...props}
                label={l`Options for ${name}`}
                color="secondary"
                size="small"
                variant="ghost"
                shape="round">
                <ButtonIcon icon={Ellipsis} />
              </Button>
            )}
          </Menu.Trigger>
          <Menu.Outer>
            <Menu.Group>
              <Menu.Item
                label={l`Remove behavior`}
                destructive
                onPress={onRemove}>
                <Menu.ItemText>
                  <Trans>Remove behavior</Trans>
                </Menu.ItemText>
                <Menu.ItemIcon icon={Trash} />
              </Menu.Item>
            </Menu.Group>
          </Menu.Outer>
        </Menu.Root>
      ) : (
        <Button
          label={l`Options for ${name}`}
          color="secondary"
          size="small"
          variant="ghost"
          shape="round"
          disabled>
          <ButtonIcon icon={Ellipsis} />
        </Button>
      )}
    </SettingsList.Item>
    {rule.type === 'revokeVerification' && rule.mode === 'specific' && (
      <VerifierPicker
        selected={rule.verifiers}
        multiple
        disabled={disabled}
        onChange={verifiers => onChange({...rule, verifiers})}
      />
    )}
    {rule.type === 'verifyUser' && rule.mode === 'specific' && (
      <VerifierPicker
        selected={rule.verifier ? [rule.verifier] : []}
        multiple={false}
        disabled={disabled}
        onChange={dids => onChange({...rule, verifier: dids[0]})}
      />
    )}
    </View>
  )
}
