import {isValidDid, isValidHandle} from '@atproto/syntax'
import {UnicodeString} from '@bsky/sdk/richtext'

const labelPattern = String.raw`\[[^\]]+\][ \t]*\(`
const angleDestinationPattern = String.raw`<[^<>\r\n]+>`
const bareDestinationPattern = String.raw`(?:\\.|[^\\()<>\r\n]|\((?:\\.|[^\\()<>\r\n])*\))+`

/** Angle destinations protect parentheses; bare destinations allow balanced pairs. */
export const MARKDOWN_LINK_PATTERN = new RegExp(
  `${labelPattern}(${angleDestinationPattern}|${bareDestinationPattern})\\)`,
  'g',
)

/** Escaped wrappers may also contain an independently escaped angle destination. */
export const ESCAPED_MARKDOWN_LINK_PATTERN = new RegExp(
  `${labelPattern}(${String.raw`\\*`}${angleDestinationPattern}|${bareDestinationPattern})\\)`,
  'g',
)

/** Punctuation escapes decoded in masked link destinations. */
export const MARKDOWN_ESCAPE_PATTERN =
  /\\([!"#$%&'()*+,\-./:;<=>?@[\]\\^_`{|}~])/g

/** Custom emoji destinations use labels without creating links. */
export function isEmojiDestination(destination: string) {
  return /^:[^\s:]{1,128}:$/u.test(destination)
}

export function unwrapMarkdownDestination(destination: string): string {
  return (
    destination.startsWith('<') ? destination.slice(1, -1).trim() : destination
  ).replace(MARKDOWN_ESCAPE_PATTERN, '$1')
}

/** Remove destination delimiters and Markdown punctuation escapes. */
export function normalizeMarkdownLinkDestination(destination: string): string {
  const uri = unwrapMarkdownDestination(destination)
  // A bare hostname with a numeric port is still a web destination.
  const isHostWithPort =
    /^(?:localhost|[^/:?#]+\.[^/:?#]+):\d+(?:[/?#]|$)/i.test(uri)
  return !isHostWithPort && /^[a-z][a-z0-9+.-]*:/i.test(uri)
    ? uri
    : `https://${uri}`
}

/** Tags are at most this many graphemes long, as the lexicon allows. */
const MAX_TAG_GRAPHEMES = 64

/**
 * The tag a masked link's destination names, if it's a hashtag rather than a
 * URL, e.g. "meow" for `[text](#meow)`.
 */
export function getMarkdownTagDestination(
  destination: string,
): string | undefined {
  if (destination.startsWith('<')) return undefined
  const value = destination.replace(MARKDOWN_ESCAPE_PATTERN, '$1')
  const tag = /^#([^\s#]\S*)$/u.exec(value)?.[1]
  if (!tag || new UnicodeString(tag).graphemeLength > MAX_TAG_GRAPHEMES) {
    return undefined
  }
  return tag
}

/** Keep parentheses in a URL from closing a generated masked link. */
export function formatMarkdownLinkDestination(uri: string): string {
  const escaped = uri.replace(/\\/g, '\\\\')
  return /[()]/.test(uri) ? `<${escaped}>` : escaped
}

/** Highlight a masked link while leaving its angle delimiters plain. */
export function getMarkdownLinkHighlightRanges(
  raw: string,
  destination: string,
) {
  if (!destination.startsWith('<')) return [{start: 0, end: raw.length}]
  const start = raw.length - destination.length - 1
  return [
    {start: 0, end: start},
    {start: start + 1, end: raw.length - 2},
    {start: raw.length - 1, end: raw.length},
  ]
}

/** Masked mentions accept a handle or an explicit DID as their destination. */
export function getMarkdownMentionDestination(
  destination: string,
): string | undefined {
  const value = unwrapMarkdownDestination(destination)
  if (value.startsWith('@') && isValidHandle(value.slice(1))) {
    return value.slice(1).toLowerCase()
  }
  return isValidDid(value) ? value : undefined
}
