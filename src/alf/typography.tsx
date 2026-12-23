import {Children} from 'react'
import {
  type StyleProp,
  type TextProps as RNTextProps,
  type TextStyle,
  type ViewProps,
} from 'react-native'
import createEmojiRegex from 'emoji-regex'

import {UITextView} from '#/platform/ui-text-view'
import {
  type Alf,
  applyFonts,
  atoms,
  flatten,
  type MutableTextStyle,
} from '#/alf'
import {IS_IOS, IS_NATIVE, IS_WEB} from '#/env'

/**
 * Ensures that `lineHeight` defaults to a relative value of `1`, or applies
 * other relative leading atoms.
 *
 * If the `lineHeight` value is > 2, we assume it's an absolute value and
 * returns it as-is.
 */
export function normalizeTextStyles(
  styles: StyleProp<TextStyle>,
  {
    fontScale,
    fontFamily,
    fontLetterSpacing,
  }: {
    fontScale: number
    fontFamily: Alf['fonts']['family']
    fontLetterSpacing: Alf['fonts']['letterSpacing']
  } & Pick<Alf, 'flags'>,
) {
  const s: MutableTextStyle = {...flatten(styles)}

  // should always be defined on these components
  s.fontSize = (s.fontSize || atoms.text_md.fontSize) * fontScale

  if (s?.lineHeight) {
    if (s.lineHeight !== 0 && s.lineHeight <= 2) {
      s.lineHeight = Math.round(s.fontSize * s.lineHeight)
    }
  } else if (!IS_NATIVE) {
    s.lineHeight = s.fontSize
  }

  applyFonts(s, fontFamily, fontLetterSpacing)

  return s
}

export type StringChild = string | (string | null)[]
export type TextProps = RNTextProps & Pick<ViewProps, 'onTouchStart'> & {
  /** Paint the text with a horizontal gradient. */
  gradient?: {colors: string[]; segmented?: boolean}
  /**
   * Lets the user select text, to use the native copy and paste functionality.
   */
  selectable?: boolean
  /**
   * Provides `data-*` attributes to the underlying `UITextView` component on
   * web only.
   */
  dataSet?: Record<string, string | number | undefined>
  /**
   * Appears as a small tooltip on web hover.
   */
  title?: string
  /**
   * Whether the children could possibly contain emoji.
   */
  emoji?: boolean
}

const EMOJI = createEmojiRegex()

export function childHasEmoji(children: React.ReactNode) {
  let hasEmoji = false
  Children.forEach(children, child => {
    if (typeof child === 'string' && createEmojiRegex().test(child)) {
      hasEmoji = true
    }
  })
  return hasEmoji
}

export function renderChildrenWithEmoji(
  children: React.ReactNode,
  props: Omit<TextProps, 'children'> = {},
  emoji: boolean,
  preserveWebEmoji = false,
) {
  // Browser font fallback covers nested text and editable text on one baseline.
  if (IS_WEB && !preserveWebEmoji) return children
  if (IS_WEB) {
    return Children.map(children, child => {
      if (typeof child !== 'string') return child
      const emojis = child.match(EMOJI)
      if (!emojis) return child
      return child.split(EMOJI).map((part, index) => [
        part,
        emojis[index] ? (
          <UITextView
            key={index}
            style={
              {color: '#000', WebkitTextFillColor: 'initial'} as TextStyle
            }>
            {emojis[index]}
          </UITextView>
        ) : null,
      ])
    })
  }
  if (!IS_IOS || !emoji) {
    return children
  }
  return Children.map(children, child => {
    if (typeof child !== 'string') return child

    const emojis = child.match(EMOJI)

    if (emojis === null) {
      return child
    }

    return child.split(EMOJI).map((stringPart, index) => [
      stringPart,
      emojis[index] ? (
        <UITextView
          {...props}
          style={[
            props?.style,
            {
              fontFamily: 'System',
            },
          ]}
          key={index}>
          {emojis[index]}
        </UITextView>
      ) : null,
    ])
  })
}

const SINGLE_EMOJI_RE =
  /^[\p{Emoji_Presentation}\p{Extended_Pictographic}\uFE0F\u200D]+$/u
export function isOnlyEmoji(text: string) {
  return text.length <= 15 && SINGLE_EMOJI_RE.test(text)
}
