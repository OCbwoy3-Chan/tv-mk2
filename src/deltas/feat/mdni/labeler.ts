import {createServiceClient} from '#/lib/lexClient'
import {com} from '#/lexicons'

const client = createServiceClient('https://labeler.unlabeled.fyi')
const LABELER_DID = 'did:plc:4wll7wiqvamwv2p52ywlrtub'
const BADGE_LABELS = ['mdni', 'nsfw-account']

type Lookup = {
  did: string
  resolve: (expiresAt: number | null) => void
  reject: (error: unknown) => void
}

let pending: Lookup[] = []

export function fetchMdniLabel(did: string) {
  return new Promise<number | null>((resolve, reject) => {
    if (!pending.length) setTimeout(flush, 10)
    pending.push({did, resolve, reject})
  })
}

function flush() {
  const lookups = pending
  pending = []
  for (let i = 0; i < lookups.length; i += 25) {
    void fetchLabels(lookups.slice(i, i + 25))
  }
}

async function fetchLabels(lookups: Lookup[]) {
  try {
    const uriPatterns = lookups.flatMap(({did}) => [
      did,
      `at://${did}/app.bsky.actor.profile/self`,
    ])
    const latest = new Map<string, com.atproto.label.defs.Label>()
    let cursor: string | undefined
    do {
      const page = await client.call(com.atproto.label.queryLabels, {
        uriPatterns,
        limit: 250,
        cursor,
      })
      for (const label of page.labels) {
        if (label.src !== LABELER_DID || !BADGE_LABELS.includes(label.val)) {
          continue
        }
        const key = `${label.uri}:${label.val}`
        const previous = latest.get(key)
        if (!previous || Date.parse(label.cts) >= Date.parse(previous.cts)) {
          latest.set(key, label)
        }
      }
      cursor = page.cursor
    } while (cursor)

    for (const {did, resolve} of lookups) {
      const expiresAt = Math.max(
        ...BADGE_LABELS.flatMap(value => [
          getExpiration(latest.get(`${did}:${value}`)),
          getExpiration(latest.get(`at://${did}/app.bsky.actor.profile/self:${value}`)),
        ]),
      )
      resolve(expiresAt > Date.now() ? expiresAt : null)
    }
  } catch (error) {
    for (const lookup of lookups) lookup.reject(error)
  }
}

function getExpiration(label: com.atproto.label.defs.Label | undefined) {
  if (!label || label.neg) return 0
  return label.exp ? Date.parse(label.exp) : Number.MAX_SAFE_INTEGER
}
