import {type Messages} from '@lingui/core'

import * as persisted from '#/state/persisted'

type CompiledMessage = Exclude<Messages[string], string>

/** Only translate visible text. Tuples like ['formattedPostCount'] name runtime arguments. */
function replaceText(
  message: CompiledMessage,
  replace: (text: string) => string,
): CompiledMessage {
  return message.map(token => {
    if (typeof token === 'string') return replace(token)
    const [name, type, options] = token
    if (
      (type !== 'plural' && type !== 'select' && type !== 'selectordinal') ||
      !options ||
      typeof options !== 'object'
    ) {
      return token
    }

    const choices: Record<string, unknown> = {...options}
    for (const [key, branch] of Object.entries(options)) {
      if (Array.isArray(branch)) {
        choices[key] = replaceText(branch, replace)
      }
    }
    return [name, type, choices]
  })
}

/** Apply custom post names to the English catalog without mutating the original. */
export function applyPostReplacements(
  messages: Messages,
  locale: string,
): Messages {
  const {postName, postsName, enabled} = persisted.get('postReplacement')
  if (!enabled || !locale.startsWith('en')) return messages

  const singular = postName || 'skeet'
  const plural = postsName || 'skeets'
  const singularCapitalized = singular[0].toUpperCase() + singular.slice(1)
  const pluralCapitalized = plural[0].toUpperCase() + plural.slice(1)

  function replace(text: string) {
    return text
      .replaceAll('Posts', pluralCapitalized)
      .replaceAll('posts', plural)
      .replaceAll('Post', singularCapitalized)
      .replaceAll('post', singular)
  }

  const catalog: Messages = {}
  for (const [id, message] of Object.entries(messages)) {
    catalog[id] =
      typeof message === 'string'
        ? replace(message)
        : replaceText(message, replace)
  }
  return catalog
}
