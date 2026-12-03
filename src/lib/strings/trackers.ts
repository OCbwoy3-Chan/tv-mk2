/*
 * Query params a link carries only to say where it was shared from, or to
 * whom. They're dropped when a link is pasted or shared into a post, so the
 * post and its card point at the page itself. Only params known for that
 * alone are listed; anything that might change what opens (a video's start
 * time, a page's own options) stays. Adapted from parfait's list:
 * https://tangled.org/juliet.paris/parfait
 */
const TRACKERS_EVERYWHERE = new Set([
  'fbclid',
  'gclid',
  'dclid',
  'gbraid',
  'wbraid',
  'msclkid',
  'yclid',
  'twclid',
  'igsh',
  'igshid',
  'mc_cid',
  'mc_eid',
  'mkt_tok',
  '_hsenc',
  '_hsmi',
  'ref_src',
  'ref_url',
])

/** Params that are only a sharer's mark on particular sites. */
const TRACKERS_BY_SITE: [RegExp, Set<string>][] = [
  [/(^|\.)(youtube\.com|youtu\.be)$/, new Set(['si', 'pp', 'feature'])],
  [/(^|\.)spotify\.com$/, new Set(['si', 'context'])],
  [/(^|\.)(x\.com|twitter\.com)$/, new Set(['s', 't'])],
]

function isTracker(name: string, host: string) {
  return (
    /^utm_/i.test(name) ||
    TRACKERS_EVERYWHERE.has(name.toLowerCase()) ||
    TRACKERS_BY_SITE.some(([site, names]) => site.test(host) && names.has(name))
  )
}

function decodeParamName(name: string) {
  try {
    return decodeURIComponent(name.replace(/\+/g, ' '))
  } catch {
    return name
  }
}

/**
 * A URL without its tracking params. Returned as is if it has none, or isn't
 * an http(s) URL. Works on the string rather than `URL`, whose React Native
 * version re-encodes differently, so the params that stay are untouched.
 */
export function untrackedUrl(address: string) {
  const match =
    /^(https?:\/\/(?:[^@/?#]*@)?([^:/?#]+)[^?#]*)\?([^#]*)(#.*)?$/i.exec(
      address,
    )
  if (!match) return address
  const [, base, host, query, hash = ''] = match
  const params = query.split('&')
  const kept = params.filter(
    param =>
      !isTracker(decodeParamName(param.split('=')[0]), host.toLowerCase()),
  )
  if (kept.length === params.length) return address
  return base + (kept.length ? `?${kept.join('&')}` : '') + hash
}

/**
 * `after` with the text inserted since `before` untracked, leaving what was
 * already there alone. For inputs that only report the new value on paste.
 */
export function untrackedInsertion(before: string, after: string) {
  let start = 0
  while (
    start < before.length &&
    start < after.length &&
    before[start] === after[start]
  ) {
    start++
  }
  let end = 0
  while (
    end < before.length - start &&
    end < after.length - start &&
    before[before.length - 1 - end] === after[after.length - 1 - end]
  ) {
    end++
  }
  const inserted = after.slice(start, after.length - end)
  const cleaned = untrackedText(inserted)
  if (cleaned === inserted) return after
  return after.slice(0, start) + cleaned + after.slice(after.length - end)
}

/**
 * Text with every http(s) URL in it untracked. Punctuation after a URL (a full
 * stop, a closing bracket it didn't open) belongs to the sentence and stays.
 */
export function untrackedText(text: string) {
  return text.replace(/https?:\/\/[^\s<>"'`]+/gi, found => {
    let address = found
    let after = ''
    while (/[.,;:!?)\]]$/.test(address)) {
      const last = address.slice(-1)
      if (
        last === ')' &&
        address.split('(').length > address.split(')').length - 1
      ) {
        break
      }
      after = last + after
      address = address.slice(0, -1)
    }
    return untrackedUrl(address) + after
  })
}
