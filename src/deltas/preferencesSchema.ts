import {z} from 'zod'

export const deltasPreferencesZodSchema = z
  .object({
    // FEATURE GATES REVISION. DO NOT CHANGE. UPDATE defaultFeatureGates.tsx instead
    defaultFeatureGatesUpdateRevision: z.string().optional(),
    featureGateUpdatesEnabled: z.boolean().optional(),
    
    showBlockedMessages: z.boolean().optional(),
    showHiddenList: z.boolean().optional(),
    hidePolitics: z.boolean().optional(),
    showTealNowPlaying: z.boolean().optional(),
    showToneIndicators: z.boolean().optional(),
    showAddDazzleButton: z.boolean().optional(),
    evenMoreCustomizablePostTids: z.boolean().optional(),
    atprotoRkeyV2GenerationDefault: z
      .enum(['tid', 'prefix', 'suffix'])
      .optional(),
    atprotoRkeyV2PrefixDefault: z.string().optional(),
    atprotoRkeyV2SuffixDefault: z.string().optional(),

    tileRecommendations: z.boolean().optional(),
    tileHiddenWordCheck: z.boolean().optional(),
    atmochiCompanionEnabled: z.boolean().optional(),
    euroskyMigrationMode: z.boolean().optional(),
    euroskyDefaultVerifiers: z.boolean().optional(),
    trustEuroskyVerifiers: z.boolean().optional(),
    euroskyNotifWorkaround: z.boolean().optional(),
    euroskyLarpMode: z.boolean().optional(),

    muffin: z.boolean().optional(),

    spoofFediversePost: z.boolean().optional(),
    origoMode: z.boolean().optional(),

    spoofViaEnabled: z.boolean().optional(),
    spoofViaText: z.string().optional(),

    gta6Font: z.boolean().optional(),
    gta6FontBlobCid: z.string().optional(),
  })
  .optional()
