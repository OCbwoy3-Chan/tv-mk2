// Regex from the go implementation
// https://github.com/bluesky-social/indigo/blob/main/atproto/syntax/handle.go#L10
import {i18n} from '@lingui/core'
import {msg} from '@lingui/core/macro'

import {forceLTR} from '#/lib/strings/bidi'

const VALIDATE_REGEX =
  /^([a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/

export const MAX_SERVICE_HANDLE_LENGTH = 18

export function isValidHandle(handle: string): boolean {
  return VALIDATE_REGEX.test(handle)
}

export function makeValidHandle(str: string): string {
  if (str.length > 20) {
    str = str.slice(0, 20)
  }
  str = str.toLowerCase()
  return str.replace(/^[^a-z0-9]+/g, '').replace(/[^a-z0-9-]/g, '')
}

export function createFullHandle(name: string, domain: string): string {
  name = (name || '').replace(/[.]+$/, '')
  domain = (domain || '').replace(/^[.]+/, '')
  return `${name}.${domain}`
}

export function isInvalidHandle(handle: string): boolean {
  return handle === 'handle.invalid'
}

export function profileIdentifier(info: {did: string; handle: string}): string {
  if (
    info.handle &&
    !isInvalidHandle(info.handle) &&
    isValidHandle(info.handle)
  ) {
    return info.handle
  }
  return info.did
}

const BRIDGY_AP_SUFFIX = '.ap.brid.gy'

export function isBridgyApHandle(handle: string): boolean {
  return handle.toLowerCase().endsWith(BRIDGY_AP_SUFFIX)
}

/**
 * Converts a Bridgy Fed ActivityPub handle (`user.example.com.ap.brid.gy`)
 * back to the original fediverse address (`user@example.com`). Custom handles
 * require an original profile URL with a matching username.
 *
 * A dot in the original username is indistinguishable from the user/domain
 * separator in the handle alone, so without `originalUrl` the first label is
 * taken as the username. `originalUrl` is the profile record's
 * `bridgyOriginalUrl` (e.g. `https://example.com/@user`); its last path segment
 * is the exact username. The domain still comes from the handle, because the
 * address domain can differ from the host serving the profile page.
 */
export function getFediverseAddress(
  handle: string,
  originalUrl?: string,
): string | undefined {
  const lowercased = handle.toLowerCase()
  const hasBridgeSuffix = isBridgyApHandle(lowercased)
  if (!hasBridgeSuffix && !originalUrl) return undefined
  const rest = hasBridgeSuffix
    ? lowercased.slice(0, -BRIDGY_AP_SUFFIX.length)
    : lowercased
  const labels = rest.split('.')
  // username + at least a two-label domain
  if (labels.length < 3 || labels.some(label => !label)) return undefined

  const username = usernameFromUrl(originalUrl)
  if (username) {
    // Bridgy may rewrite characters that aren't valid in a handle label.
    for (const candidate of new Set([username, username.replace(/_/g, '-')])) {
      if (rest.startsWith(`${candidate}.`)) {
        const domain = rest.slice(candidate.length + 1)
        if (domain.includes('.')) return `${username}@${domain}`
      }
    }
  }
  if (hasBridgeSuffix) return `${labels[0]}@${labels.slice(1).join('.')}`
}

function usernameFromUrl(url: string | undefined): string | undefined {
  if (!url) return undefined
  let pathname: string
  try {
    pathname = new URL(url).pathname
  } catch {
    return undefined
  }
  const segment = pathname.split('/').filter(Boolean).pop()
  if (!segment) return undefined
  try {
    const name = decodeURIComponent(segment).replace(/^@/, '').toLowerCase()
    return name || undefined
  } catch {
    return undefined
  }
}

export function sanitizeHandle(
  handle: string,
  prefix = '',
  forceLeftToRight = true,
): string {
  const lowercasedWithPrefix = `${prefix}${
    getFediverseAddress(handle) ?? handle.toLocaleLowerCase()
  }`
  return isInvalidHandle(handle)
    ? i18n._(msg({message: `⚠Invalid Handle`}))
    : forceLeftToRight
      ? forceLTR(lowercasedWithPrefix)
      : lowercasedWithPrefix
}

export interface IsValidHandle {
  handleChars: boolean
  hyphenStartOrEnd: boolean
  frontLengthNotTooShort: boolean
  frontLengthNotTooLong: boolean
  totalLength: boolean
  overall: boolean
}

// More checks from https://github.com/bluesky-social/atproto/blob/main/packages/pds/src/handle/index.ts#L72
export function validateServiceHandle(
  str: string,
  userDomain: string,
): IsValidHandle {
  const fullHandle = createFullHandle(str, userDomain)

  const results = {
    handleChars:
      !str || (VALIDATE_REGEX.test(fullHandle) && !str.includes('.')),
    hyphenStartOrEnd: !str.startsWith('-') && !str.endsWith('-'),
    frontLengthNotTooShort: str.length >= 3,
    frontLengthNotTooLong: str.length <= MAX_SERVICE_HANDLE_LENGTH,
    totalLength: fullHandle.length <= 253,
  }

  return {
    ...results,
    overall: !Object.values(results).includes(false),
  }
}
