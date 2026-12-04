import {z} from 'zod'

export const CATALOG = 'party.tenna.eurodeltas.petCatalog'
export const PET = 'party.tenna.eurodeltas.pet'
export const CATALOG_DID = 'did:web:vessel.darkworld.download'

const id = z.string().regex(/^[A-Za-z0-9-]{1,48}$/)
const integer = (min: number, max: number) => z.number().int().min(min).max(max)

const clip = z.object({
  name: id,
  row: integer(0, 63),
  col: integer(0, 63).optional(),
  frames: integer(1, 128),
  fps: integer(1, 60),
  pad: integer(-128, 128),
})

export const petEntry = z.object({
  species: id,
  variant: id,
  label: z.string().min(1).max(100),
  frame: integer(1, 128),
  cols: integer(1, 64),
  rows: integer(1, 64),
  size: integer(1, 160),
  hitbox: z.object({
    x: integer(0, 127),
    y: integer(0, 127),
    w: integer(1, 128),
    h: integer(1, 128),
  }).optional(),
  clips: z.array(clip).min(1).max(48),
  loopStates: z.array(id).max(48),
  behavior: z.object({
    idle: id,
    walk: id,
    walkSpeed: integer(1, 200),
    walkFacesRight: z.boolean().optional(),
    ambient: z.array(z.object({
      state: id,
      enter: id.optional(),
      min: integer(0, 60_000),
      max: integer(0, 60_000),
    })).min(1).max(32),
    reactions: z.array(id).max(32),
  }),
  sheet: z.object({
    $type: z.literal('blob'),
    ref: z.object({$link: z.string().regex(/^b[a-z2-7]{20,120}$/)}),
    mimeType: z.literal('image/png'),
    size: integer(1, 1_000_000),
  }),
}).refine(entry => {
  const {frame, cols, rows, clips, hitbox, behavior, loopStates} = entry
  const names = new Set(clips.map(item => item.name))
  return frame * cols <= 4096 && frame * rows <= 4096 &&
    (!hitbox || (hitbox.x + hitbox.w <= frame && hitbox.y + hitbox.h <= frame)) &&
    names.size === clips.length &&
    clips.every(item => (item.col ?? 0) < cols &&
      item.row * cols + (item.col ?? 0) + item.frames <= cols * rows) &&
    [behavior.idle, behavior.walk, ...behavior.reactions, ...loopStates].every(name => names.has(name)) &&
    behavior.ambient.every(item => item.min <= item.max && names.has(item.state) &&
      (!item.enter || names.has(item.enter)))
})

export const catalogRecord = z.object({
  $type: z.literal(CATALOG),
  pets: z.array(petEntry).min(1).max(32),
})

export const petRecord = z.object({
  $type: z.literal(PET),
  enabled: z.boolean(),
  pet: petEntry,
})

export type PetEntry = z.infer<typeof petEntry>

export function petId(pet: PetEntry) {
  return `${pet.species}:${pet.variant}`
}

export function sheetUrl(pds: string, did: string, pet: PetEntry) {
  const url = new URL('/xrpc/com.atproto.sync.getBlob', pds)
  url.searchParams.set('did', did)
  url.searchParams.set('cid', pet.sheet.ref.$link)
  return url.toString()
}
