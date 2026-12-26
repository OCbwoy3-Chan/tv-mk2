import {AtUri} from '@atproto/syntax'

import {POST_KEYBOARD_ACTION_EVENT} from './postActions.web'

// Adapted from eurosky-social/eurosky-social-app (MIT), eurosky/fork.
const SETTINGS_CONTROL_SELECTOR = [
  'a[href]',
  'button',
  '[role="button"]',
  '[role="link"]',
  '[role="checkbox"]',
  '[role="radio"]',
  '[role="switch"]',
]
  .map(selector => `[data-keyboard-navigation-settings] ${selector}`)
  .join(', ')
const POST_SELECTOR = `[data-keyboard-navigation-post], [data-keyboard-navigation-item], ${SETTINGS_CONTROL_SELECTOR}`
const SELECTED_ATTRIBUTE = 'data-keyboard-navigation-selected'

export type PostAction =
  | 'quote'
  | 'reply'
  | 'like'
  | 'repost'
  | 'save'
  | 'share'
  | 'media'
  | 'openQuote'
  | 'menu'

const ACTION_TEST_IDS: Record<
  Exclude<PostAction, 'media' | 'openQuote'>,
  string
> = {
  quote: 'repostBtn',
  reply: 'replyBtn',
  like: 'likeBtn',
  repost: 'repostBtn',
  save: 'postBookmarkBtn',
  share: 'postShareBtn',
  menu: 'postDropdownBtn',
}

function isRendered(element: HTMLElement) {
  if (element.closest('[aria-hidden="true"], [inert]')) return false
  const style = window.getComputedStyle(element)
  if (style.display === 'none' || style.visibility === 'hidden') return false

  const rect = element.getBoundingClientRect()
  return rect.width > 0 && rect.height > 0
}

export function isPostVisible(element: HTMLElement) {
  if (!element.isConnected || !isRendered(element)) return false

  const rect = element.getBoundingClientRect()
  return (
    rect.bottom > 0 &&
    rect.top < window.innerHeight &&
    rect.right > 0 &&
    rect.left < window.innerWidth
  )
}

export function getNavigablePosts() {
  const items = Array.from(
    document.querySelectorAll<HTMLElement>(POST_SELECTOR),
  )
    .filter(isRendered)
    .filter(
      element =>
        element.getAttribute('aria-disabled') !== 'true' &&
        !element.matches(':disabled'),
    )
    .filter(element => !element.parentElement?.closest(POST_SELECTOR))
    .filter(element => {
      const rect = element.getBoundingClientRect()
      return rect.right > 0 && rect.left < window.innerWidth
    })
    .sort((a, b) => {
      const aRect = a.getBoundingClientRect()
      const bRect = b.getBoundingClientRect()
      return aRect.top - bRect.top || aRect.left - bRect.left
    })
  const focusedScope = document.activeElement?.closest<HTMLElement>(
    '[data-keyboard-navigation-scope]',
  )?.dataset.keyboardNavigationScope
  const scope =
    focusedScope ??
    (items.some(item => item.dataset.keyboardNavigationScope === 'messages')
      ? 'messages'
      : undefined)
  return scope
    ? items.filter(item => item.dataset.keyboardNavigationScope === scope)
    : items
}

/**
 * A post the page marks as the one shortcuts act on, e.g. the thread reader's
 * focused post, which follows scrolling as well as j/k.
 */
export function getCurrentPost() {
  const current = document.querySelector<HTMLElement>(
    '[data-keyboard-navigation-current="true"]',
  )
  return current && isPostVisible(current) ? current : null
}

/**
 * How far down the viewport is covered by a sticky or fixed header, so posts
 * underneath it don't count as visible.
 */
function getObscuredTop() {
  let bottom = 0
  for (const x of [window.innerWidth / 2, window.innerWidth / 4]) {
    let element = document.elementFromPoint?.(x, 1) ?? null
    while (element && element !== document.body) {
      const {position} = window.getComputedStyle(element)
      if (position === 'sticky' || position === 'fixed') {
        const rect = element.getBoundingClientRect()
        if (rect.top <= 1 && rect.bottom < window.innerHeight / 2) {
          bottom = Math.max(bottom, rect.bottom)
        }
      }
      element = element.parentElement
    }
  }
  return bottom
}

/** Share of a post that needs to be in view for it to be selected first. */
const INITIAL_VISIBLE_SHARE = 0.6

/**
 * The post to select when nothing is: the first one that's mostly in view
 * below any header, rather than one that's almost scrolled away.
 */
export function getInitialVisiblePost(posts: HTMLElement[]) {
  const top = getObscuredTop()
  const bottom = window.innerHeight
  const mostlyVisible = posts.find(post => {
    if (!isPostVisible(post)) return false
    const rect = post.getBoundingClientRect()
    const visible = Math.min(rect.bottom, bottom) - Math.max(rect.top, top)
    const fits = Math.min(rect.height, bottom - top)
    return visible > 0 && visible >= fits * INITIAL_VISIBLE_SHARE
  })
  return mostlyVisible ?? posts.find(isPostVisible)
}

/** Whether all of a post is in view below any header. */
export function isPostFullyVisible(element: HTMLElement) {
  const rect = element.getBoundingClientRect()
  return rect.top >= getObscuredTop() && rect.bottom <= window.innerHeight
}

export function setPostSelected(element: HTMLElement, selected: boolean) {
  if (selected) {
    element.setAttribute(SELECTED_ATTRIBUTE, 'true')
  } else {
    element.removeAttribute(SELECTED_ATTRIBUTE)
  }
}

/**
 * Where a post's action controls are. Usually inside the post, but a post can
 * point to controls elsewhere, e.g. the thread reader's bar, by name.
 */
function getPostActionsRoot(element: HTMLElement) {
  const name = element.dataset.keyboardNavigationActions
  if (!name) return element
  return (
    document.querySelector<HTMLElement>(
      `[data-keyboard-navigation-actions-target="${CSS.escape(name)}"]`,
    ) ?? element
  )
}

export function clickPostAction(
  element: HTMLElement,
  action: PostAction,
  dropdown = false,
) {
  if (action === 'media' || action === 'openQuote') {
    const targets = getPostMediaTargets(element)
    const quote = targets.find(target => target.kind === 'quote')
    if (action === 'openQuote' && quote) return openPostMediaTarget(quote)

    const media = targets.find(target => target.kind !== 'quote')
    if (media) return openPostMediaTarget(media)
    if (!quote) return false

    // Limit fallback to the quote's own embed, not its header or a deeper quote.
    const embed = quote.control.querySelector<HTMLElement>(
      '[data-keyboard-navigation-embed], ' + EMBED_TARGET_SELECTOR,
    )
    if (!embed) return false
    const nested = getPostMediaTargets(
      embed.matches(EMBED_TARGET_SELECTOR) ? quote.control : embed,
    ).find(target => target.kind !== 'quote')
    return nested ? openPostMediaTarget(nested) : false
  }
  const control = getPostActionsRoot(element).querySelector<HTMLElement>(
    `[data-testid="${ACTION_TEST_IDS[action]}"]`,
  )
  if (!control) return false

  if (control.getAttribute('aria-disabled') === 'true') return false
  if (action === 'quote' || (action === 'repost' && !dropdown)) {
    return !control.dispatchEvent(
      new CustomEvent(POST_KEYBOARD_ACTION_EVENT, {
        bubbles: true,
        cancelable: true,
        detail: {action, openAccountSwitcher: dropdown},
      }),
    )
  }
  if (dropdown) {
    if (control.dataset.keyboardDropdown === 'true') {
      control.dispatchEvent(
        new MouseEvent('click', {bubbles: true, shiftKey: true}),
      )
      return true
    }
    if (action === 'repost') {
      control.click()
      return true
    }
    return false
  }
  control.click()

  return true
}

export function clickPost(element: HTMLElement) {
  if (element.dataset.keyboardNavigationClickable === 'true') {
    element.click()
    return true
  }
  return false
}

export function getPostHref(element: HTMLElement) {
  return element.dataset.keyboardNavigationHref
}

export function getPostAnnouncement(element: HTMLElement) {
  return (element.getAttribute('aria-label') || element.textContent || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240)
}

export type PostMediaTarget = {
  kind: 'media' | 'embed' | 'quote'
  control: HTMLElement
}

const EMBED_TARGET_SELECTOR = '[data-keyboard-navigation-embed-target]'

/** Collect top-level attachments without reaching into a quoted post's embeds. */
export function getPostMediaTargets(element: HTMLElement): PostMediaTarget[] {
  if (
    element.dataset.keyboardNavigationWarning &&
    element.getAttribute('aria-expanded') === 'true' &&
    element.parentElement
  ) {
    element = element.parentElement
  }
  const boundaries = Array.from(
    element.querySelectorAll<HTMLElement>(EMBED_TARGET_SELECTOR),
  ).filter(boundary => {
    const parent = boundary.parentElement?.closest(EMBED_TARGET_SELECTOR)
    return !parent || !element.contains(parent)
  })
  const containers = boundaries.length ? boundaries : [element]
  const targets: PostMediaTarget[] = []
  const selectors = [
    '[data-testid="quotedPostOpenBtn"]',
    '[data-testid="postMediaOpenBtn"]',
    '[data-keyboard-navigation-embed] iframe',
    '[data-testid="postEmbedOpenBtn"]',
    '[data-keyboard-navigation-warning]:not([aria-expanded="true"])',
    '.wsky-post__media [role="button"]',
    '[data-keyboard-navigation-embed] a[href], [data-keyboard-navigation-embed] [role="link"], [data-keyboard-navigation-embed] [role="button"]',
  ]
  for (const container of containers) {
    for (const selector of selectors) {
      const control = Array.from(
        container.querySelectorAll<HTMLElement>(selector),
      ).find(
        candidate =>
          isControlAvailable(candidate) &&
          !candidate.closest('[aria-hidden="true"], [inert]') &&
          (!candidate.hasAttribute('data-keyboard-navigation-warning') ||
            candidate.getAttribute('aria-expanded') !== 'true') &&
          (!boundaries.length ||
            candidate.closest(EMBED_TARGET_SELECTOR) === container),
      )
      if (!control) continue
      const kind = container.dataset.keyboardNavigationEmbedTarget
      targets.push({
        control,
        kind:
          kind === 'quote' || kind === 'embed' || kind === 'media'
            ? kind
            : control.dataset.testid === 'quotedPostOpenBtn'
              ? 'quote'
              : control.dataset.testid === 'postMediaOpenBtn' ||
                  control.closest('.wsky-post__media')
                ? 'media'
                : 'embed',
      })
      break
    }
  }
  if (targets.length) return targets

  const warnings = [
    ...(element.matches('[data-keyboard-navigation-warning]') ? [element] : []),
    ...element.querySelectorAll<HTMLElement>(
      '[data-keyboard-navigation-warning]',
    ),
  ].filter(
    control =>
      control.getAttribute('aria-expanded') !== 'true' &&
      !control.closest('[aria-hidden="true"], [inert]') &&
      !control.closest('[data-testid="quotedPostOpenBtn"]') &&
      isControlAvailable(control),
  )
  return warnings.map(control => ({kind: 'embed', control}))
}

/** A post warning is replaced by the revealed post when its label is opened. */
export function getRevealedPostWarning(
  warning: HTMLElement,
  container: HTMLElement | null,
) {
  if (warning.isConnected || !warning.dataset.keyboardNavigationWarning) return
  return getNavigablePosts().find(post => container?.contains(post))
}

function isControlAvailable(control: HTMLElement) {
  return (
    control.getAttribute('aria-disabled') !== 'true' &&
    !control.matches(':disabled')
  )
}

/** Use the actual control so playback and external-media consent work as usual. */
export function openPostMediaTarget({control}: PostMediaTarget): boolean {
  if (!control.isConnected || !isControlAvailable(control)) return false
  if (
    control.dataset.keyboardNavigationWarning &&
    control.getAttribute('aria-expanded') === 'true'
  ) {
    const targets = getPostMediaTargets(control)
    return targets.length === 1 ? openPostMediaTarget(targets[0]) : false
  }
  if (control.tagName === 'IFRAME') {
    control.focus()
  } else {
    const player = control.closest<HTMLElement>(
      '[data-testid="postVideoFocusTarget"]',
    )
    control.click()
    if (player) {
      player.focus({preventScroll: true})
      // Playback can replace the clicked control during the next render.
      requestAnimationFrame(() => {
        if (player.isConnected) player.focus({preventScroll: true})
      })
    }
  }
  return true
}

export function getPostAuthorRoute(element: HTMLElement) {
  const uri = element.dataset.keyboardNavigationPost
  if (!uri) return
  try {
    const post = new AtUri(uri)
    if (post.collection !== 'app.bsky.feed.post' || !post.rkey) return
    return {name: 'Profile' as const, params: {name: post.host}}
  } catch {
    return
  }
}

export function getPostActivityRoute(element: HTMLElement, key: string) {
  const routes = {
    l: 'PostLikedBy',
    t: 'PostRepostedBy',
    q: 'PostQuotes',
  } as const
  if (key !== 'l' && key !== 't' && key !== 'q') return
  const uri = element.dataset.keyboardNavigationPost
  if (!uri) return
  try {
    const post = new AtUri(uri)
    if (post.collection !== 'app.bsky.feed.post' || !post.rkey) return
    return {name: routes[key], params: {name: post.host, rkey: post.rkey}}
  } catch {
    return
  }
}

/** Option can also report AltGraph on macOS; altKey is the modifier we need. */
export function getPostActivityShortcut(
  element: HTMLElement,
  event: KeyboardEvent,
) {
  if (
    !event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    event.repeat
  )
    return
  // Option may produce a symbol instead of the letter in event.key.
  const key = ['l', 't', 'q'].includes(event.key.toLowerCase())
    ? event.key.toLowerCase()
    : event.code.replace(/^Key/, '').toLowerCase()
  return getPostActivityRoute(element, key)
}

/** Switch the page's own tab bar, including tabs outside its scroll viewport. */
export function switchPageTab(direction: 1 | -1) {
  const tabBar = Array.from(
    document.querySelectorAll<HTMLElement>('[data-keyboard-navigation-tabs]'),
  ).find(element => {
    if (!isRendered(element)) return false
    const rect = element.getBoundingClientRect()
    return rect.right > 0 && rect.left < window.innerWidth
  })
  if (!tabBar) return false
  const tabs = Array.from(
    tabBar.querySelectorAll<HTMLElement>('[role="tab"]'),
  ).filter(
    tab =>
      tab.getAttribute('aria-disabled') !== 'true' && !tab.matches(':disabled'),
  )
  const index = tabs.findIndex(
    tab => tab.getAttribute('aria-selected') === 'true',
  )
  if (index < 0 || tabs.length < 2) return false
  tabs[(index + direction + tabs.length) % tabs.length].click()
  return true
}
