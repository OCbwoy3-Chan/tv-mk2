/**
 * TipTap is a stateful rich-text editor, which is extremely useful
 * when you _want_ it to be stateful formatting such as bold and italics.
 *
 * However we also use "stateless" behaviors, specifically for URLs
 * where the text itself drives the formatting.
 *
 * This plugin uses a regex to detect URIs and then applies
 * link decorations (a <span> with the "autolink") class. That avoids
 * adding any stateful formatting to TipTap's document model.
 *
 * We then run the URI detection again when constructing the
 * RichText object from TipTap's output and merge their features into
 * the facet-set.
 */

import {RichText, UnicodeString, URL_REGEX} from '@bsky/sdk/richtext'
import {Mark} from '@tiptap/core'
import {type Node as ProsemirrorNode} from '@tiptap/pm/model'
import {Plugin, PluginKey} from '@tiptap/pm/state'
import {Decoration, DecorationSet} from '@tiptap/pm/view'

import {
  getMarkdownLinkHighlightRanges,
  getMarkdownMentionDestination,
  MARKDOWN_LINK_PATTERN,
} from '#/lib/strings/markdown-links'
import {
  getEnclosedFacet,
  getFacetSyntaxPreview,
  isEscapedFacetSyntax,
  isInsideEscapedFacetSyntax,
} from '#/lib/strings/rich-text-manip'
import {isValidDomain} from '#/lib/strings/url-helpers'

export const LinkDecorator = Mark.create({
  name: 'link-decorator',
  priority: 1000,
  keepOnSplit: false,
  inclusive() {
    return true
  },
  addProseMirrorPlugins() {
    return [linkDecorator()]
  },
})

/** Link highlights and dimmed syntax in the web post editor. */
export function getLinkDecorations(
  doc: ProsemirrorNode,
  resolvedHandles: readonly string[] = [],
) {
  const decorations: Decoration[] = []

  doc.descendants((node, pos) => {
    if (node.isText && node.text) {
      const textContent = node.textContent
      const maskedRanges: {from: number; to: number}[] = []
      const richtext = new RichText({text: textContent})
      richtext.detectFacetsWithoutResolution()
      const {preview, indices} = getFacetSyntaxPreview(richtext)
      for (const index of indices) {
        decorations.push(
          Decoration.inline(
            pos + index,
            pos + index + 1,
            {class: 'composer-syntax'},
            {removedSyntax: true},
          ),
        )
      }

      // markdown links [text](url)
      const markdownRegex = new RegExp(MARKDOWN_LINK_PATTERN)
      let markdownMatch
      while ((markdownMatch = markdownRegex.exec(textContent)) !== null) {
        if (isEscapedFacetSyntax(textContent, markdownMatch.index)) continue
        maskedRanges.push({
          from: markdownMatch.index,
          to: markdownMatch.index + markdownMatch[0].length,
        })
        const handle = getMarkdownMentionDestination(markdownMatch[1])
        if (
          handle &&
          !handle.startsWith('did:') &&
          !resolvedHandles.includes(handle)
        )
          continue
        for (const range of getMarkdownLinkHighlightRanges(
          markdownMatch[0],
          markdownMatch[1],
        )) {
          decorations.push(
            Decoration.inline(
              pos + markdownMatch.index + range.start,
              pos + markdownMatch.index + range.end,
              {class: 'autolink'},
            ),
          )
        }
      }

      for (const match of textContent.matchAll(/<([^<>\n]+)>/g)) {
        if (
          isEscapedFacetSyntax(textContent, match.index) ||
          isInsideEscapedFacetSyntax(
            textContent,
            match.index,
            match.index + match[0].length,
          )
        ) {
          continue
        }

        const content = match[1]
        const trimmed = content.trim()
        const facet = getEnclosedFacet(trimmed)
        // Mention segments below are gated on handle resolution.
        if (!facet || trimmed.startsWith('@')) continue

        const contentStart = match.index + 1 + content.indexOf(trimmed)
        const unicode = new UnicodeString(trimmed)
        const from =
          contentStart + unicode.slice(0, facet.index.byteStart).length
        const to = contentStart + unicode.slice(0, facet.index.byteEnd).length
        decorations.push(
          Decoration.inline(pos + from, pos + to, {
            class: 'autolink',
          }),
        )
      }

      // Typed mentions are plain text in TipTap unless chosen from typeahead.
      if (textContent.includes('@')) {
        let from = 0
        for (const segment of preview.segments()) {
          const to = from + segment.text.length
          if (
            segment.mention &&
            resolvedHandles.includes(segment.mention.did.toLowerCase()) &&
            !maskedRanges.some(range => from < range.to && to > range.from)
          ) {
            decorations.push(
              Decoration.inline(pos + from, pos + to, {class: 'mention'}),
            )
          }
          from = to
        }
      }

      // regular links
      iterateUris(textContent, (from, to) => {
        /*
         * Automatic URLs can swallow the closing parenthesis and punctuation.
         * The explicit masked link already supplies the correct highlight.
         */
        if (maskedRanges.some(range => from < range.to && to > range.from)) {
          return
        }
        if (isInsideEscapedFacetSyntax(textContent, from, to)) return
        decorations.push(
          Decoration.inline(pos + from, pos + to, {
            class: 'autolink',
          }),
        )
      })
    }
  })

  return DecorationSet.create(doc, decorations)
}

type LinkDecoratorState = {
  handles: readonly string[]
  decorations: DecorationSet
}

export const linkDecoratorKey = new PluginKey<LinkDecoratorState>(
  'link-decorator',
)

function linkDecorator() {
  return new Plugin<LinkDecoratorState>({
    key: linkDecoratorKey,
    state: {
      init: (_, {doc}) => ({handles: [], decorations: getLinkDecorations(doc)}),
      apply: (transaction, previous) => {
        const updated = transaction.getMeta(linkDecoratorKey) as
          readonly string[] | undefined
        if (!transaction.docChanged && !updated) return previous
        const handles = updated ?? previous.handles
        return {
          handles,
          decorations: getLinkDecorations(transaction.doc, handles),
        }
      },
    },
    props: {
      decorations(state) {
        return linkDecoratorKey.getState(state)?.decorations
      },
    },
  })
}

function iterateUris(str: string, cb: (from: number, to: number) => void) {
  let match
  const re = new RegExp(URL_REGEX)
  while ((match = re.exec(str))) {
    let uri = match[2]
    if (!uri.startsWith('http')) {
      const domain = match.groups?.domain
      if (!domain || !isValidDomain(domain)) {
        continue
      }
      uri = `https://${uri}`
    }
    let from = str.indexOf(match[2], match.index)
    let to = from + match[2].length
    // strip ending puncuation
    if (/[.,;!?]$/.test(uri)) {
      uri = uri.slice(0, -1)
      to--
    }
    if (/[)]$/.test(uri) && !uri.includes('(')) {
      uri = uri.slice(0, -1)
      to--
    }
    cb(from, to)
  }
}
