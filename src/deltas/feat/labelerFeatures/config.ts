import {z} from 'zod'

export const ruleSchema = z.discriminatedUnion('type', [
  z.object({type: z.literal('filter'), value: z.enum(['hide', 'warn'])}),
  z.object({type: z.literal('blur'), value: z.enum(['media', 'content'])}),
  z.object({type: z.literal('mdni')}),
  z.object({
    type: z.literal('revokeVerification'),
    mode: z.enum(['all', 'specific']),
    verifiers: z.array(z.string().startsWith('did:')),
  }),
  z.object({
    type: z.literal('verifyUser'),
    mode: z.enum(['labeler', 'specific']),
    verifier: z.string().startsWith('did:').optional(),
  }),
])
export type Rule = z.infer<typeof ruleSchema>

const configSchema = z.object({
  enabled: z.boolean().optional(),
  show: z.boolean().optional(),
  showInFeed: z.boolean().optional(),
  showInThread: z.boolean().optional(),
  customBehavior: z.boolean().optional(),
  rules: z.array(ruleSchema).nullable().optional(),
})
export type Configuration = z.infer<typeof configSchema>

export const labelerFeaturesSchema = z.record(z.string(), z.object({
  wide: configSchema.optional(),
  labels: z.record(z.string(), configSchema).optional(),
}))
export type LabelerFeatures = z.infer<typeof labelerFeaturesSchema>

export const UNLABELED = 'did:plc:dummydidplsreplacelater' // DO NOT !!!!!
export const defaults = {
  enabled: false,
  show: true,
  showInFeed: true,
  showInThread: true,
  customBehavior: false,
  rules: null,
} satisfies Configuration

export function resolveConfiguration(features: LabelerFeatures, did: string, label?: string): Configuration {
  const entry = features[did]
  const wide = entry?.wide
  const individual = label ? entry?.labels?.[label] : undefined
  const preset: Configuration | undefined = did === UNLABELED && label === 'mdni'
    ? {enabled: true, customBehavior: true, rules: [{type: 'mdni'}]}
    : undefined
  return {
    ...defaults,
    ...preset,
    ...(wide?.enabled ? wide : undefined),
    ...(individual?.enabled ? individual : undefined),
  }
}
