// Adapted from eurosky-social/eurosky-social-app (MIT), eurosky/fork.
import {useEffect, useRef, useState} from 'react'
import {View} from 'react-native'
import {useLingui} from '@lingui/react/macro'
import {useHotkeysContext} from 'react-hotkeys-hook'

import {useNonReactiveCallback} from '#/lib/hooks/useNonReactiveCallback'
import {emitSoftReset} from '#/state/events'
import {useSession} from '#/state/session'
import {atoms as a, useTheme} from '#/alf'
import * as Dialog from '#/components/Dialog'
import {Text} from '#/components/Typography'
import {handleOverlayNavigation} from '#/features/keyboardShortcuts/overlayNavigation.web'
import {goBack, navigate, navigateToPath} from '#/Navigation'
import {router} from '#/routes'
import {listenOpenKeyboardShortcuts} from './events'
import {KeyboardShortcutsDialog} from './KeyboardShortcutsDialog'
import {
  clickPost,
  clickPostAction,
  getCurrentPost,
  getInitialVisiblePost,
  getNavigablePosts,
  getPostActivityShortcut,
  getPostAnnouncement,
  getPostAuthorRoute,
  getPostHref,
  getRevealedPostWarning,
  isPostFullyVisible,
  isPostVisible,
  type PostAction,
  setPostSelected,
  switchPageTab,
} from './postNavigation.web'
import {useKeyboardShortcutsPreference} from './preferences'

const CHORD_TIMEOUT_MS = 1000
const APP_CHARACTER_KEYS = new Set([
  '?',
  '[',
  ']',
  '/',
  'u',
  'g',
  'n',
  'h',
  'j',
  'k',
  'i',
  'o',
  'm',
  'r',
  'l',
  't',
  'b',
  's',
  'q',
  'x',
  'p',
])

const POST_ACTIONS: Partial<Record<string, PostAction>> = {
  i: 'media',
  o: 'openQuote',
  m: 'menu',
  r: 'reply',
  l: 'like',
  t: 'repost',
  q: 'quote',
  s: 'save',
  x: 'share',
}

type FeedReturnTarget = {
  postUri: string
  sourcePath: string
  destinationPath: string
  viewportTop: number
}

/** What identifies a navigable item across re-renders, if anything. */
function getNavigationKey(element: HTMLElement) {
  const {keyboardNavigationPost, testid} = element.dataset
  return keyboardNavigationPost
    ? `post:${keyboardNavigationPost}:${testid ?? ''}`
    : testid
}

function getCurrentPath() {
  return window.location.pathname + window.location.search
}

export function KeyboardShortcuts() {
  const t = useTheme()
  const {t: l} = useLingui()
  const {hasSession, currentAccount} = useSession()
  const {enabled} = useKeyboardShortcutsPreference()
  const {activeScopes, disableScope, enableScope} = useHotkeysContext()
  const dialogControl = Dialog.useDialogControl()
  const selectedPostRef = useRef<HTMLElement | null>(null)
  const preferSelectedPostRef = useRef(false)
  const selectedWarningContainerRef = useRef<HTMLElement | null>(null)
  const originalTabIndexRef = useRef<string | null>(null)
  const pendingChordRef = useRef<string | null>(null)
  const chordTimeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined)
  const openedPostTimeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined)
  const restoreTimeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined)
  const revealTimeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined)
  /** The last item selected, to carry on from once the selection is gone. */
  const lastTargetRef = useRef<{
    element: HTMLElement
    key: string | undefined
    path: string
    resume?: IntersectionObserver
  }>(undefined)
  const feedReturnTargetsRef = useRef<FeedReturnTarget[]>([])
  const [announcement, setAnnouncement] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)

  const globalScopeActive =
    activeScopes.includes('*') || activeScopes.includes('global')

  const clearChord = () => {
    pendingChordRef.current = null
    clearTimeout(chordTimeoutRef.current)
  }

  const clearSelection = useNonReactiveCallback((updateAnnouncement = true) => {
    if (lastTargetRef.current?.resume) {
      lastTargetRef.current.resume.disconnect()
      lastTargetRef.current = undefined
    }
    const selected = selectedPostRef.current
    if (!selected) return false

    setPostSelected(selected, false)
    if (originalTabIndexRef.current === null) {
      selected.removeAttribute('tabindex')
    } else {
      selected.setAttribute('tabindex', originalTabIndexRef.current)
    }
    if (document.activeElement === selected) selected.blur()

    selectedPostRef.current = null
    preferSelectedPostRef.current = false
    selectedWarningContainerRef.current = null
    originalTabIndexRef.current = null
    if (updateAnnouncement) setAnnouncement('')
    return true
  })

  /**
   * Selects a post. `scrollIntoView` centres it, or with 'ifNeeded', only
   * scrolls when it isn't already fully in view.
   */
  const selectPost = (
    post: HTMLElement,
    scrollIntoView: boolean | 'ifNeeded' = true,
  ) => {
    if (selectedPostRef.current === post) return

    clearSelection()
    selectedPostRef.current = post
    lastTargetRef.current = {
      element: post,
      key: getNavigationKey(post),
      path: getCurrentPath(),
    }
    selectedWarningContainerRef.current = post.dataset.keyboardNavigationWarning
      ? post.parentElement
      : null
    originalTabIndexRef.current = post.getAttribute('tabindex')
    setPostSelected(post, true)
    post.setAttribute('tabindex', '-1')
    post.focus({preventScroll: true})
    if (
      scrollIntoView === true ||
      (scrollIntoView === 'ifNeeded' && !isPostFullyVisible(post))
    ) {
      post.scrollIntoView({
        block:
          post.getBoundingClientRect().height > window.innerHeight
            ? 'start'
            : 'center',
        inline: 'nearest',
      })
    }

    const summary = getPostAnnouncement(post)
    setAnnouncement(summary ? l`Selected item: ${summary}` : l`Selected item`)
  }

  /**
   * The last selected item on this page, found again if the list replaced
   * its element, while any of it is still in view.
   */
  const findLastTarget = (posts: HTMLElement[]) => {
    const last = lastTargetRef.current
    if (!last || last.path !== getCurrentPath()) return undefined
    const element = posts.includes(last.element)
      ? last.element
      : last.key
        ? posts.find(post => getNavigationKey(post) === last.key)
        : undefined
    return element && isPostVisible(element) ? element : undefined
  }

  const moveSelection = useNonReactiveCallback((direction: 1 | -1) => {
    const posts = getNavigablePosts()
    if (posts.length === 0) return false
    if (lastTargetRef.current?.resume) {
      const last = findLastTarget(posts)
      if (last) {
        selectPost(last, false)
        return true
      }
      clearSelection()
    }
    syncCurrentPost()

    let selected = selectedPostRef.current
    let currentIndex = selected ? posts.indexOf(selected) : -1
    if (!selected || !isPostVisible(selected) || currentIndex < 0) {
      /*
       * If the list replaced the selected element, continue from its
       * replacement rather than starting over mid-scroll.
       */
      const last = findLastTarget(posts)
      if (last) {
        selected = last
        currentIndex = posts.indexOf(last)
      } else {
        // Start from what's in view, without jumping the page
        const initial = getInitialVisiblePost(posts)
        if (!initial) return false
        selectPost(initial, 'ifNeeded')
        return true
      }
    }

    const nextIndex = Math.max(
      0,
      Math.min(posts.length - 1, currentIndex + direction),
    )
    selectPost(posts[nextIndex])
    return true
  })

  /**
   * Moves the selection to the post the page marks as current (the thread
   * reader's focused post) when that changed without j/k, e.g. by scrolling
   * or tapping, so shortcuts act on the post that looks selected.
   */
  const syncCurrentPost = () => {
    const current = getCurrentPost()
    if (!current) return
    const selected = selectedPostRef.current
    if (
      selected === current ||
      (selected &&
        isPostVisible(selected) &&
        !selected.dataset.keyboardNavigationReader)
    ) {
      return
    }
    selectPost(current, false)
  }

  const getSelectedVisiblePost = () => {
    syncCurrentPost()
    const selected = selectedPostRef.current
    if (selected) {
      const revealed = getRevealedPostWarning(
        selected,
        selectedWarningContainerRef.current,
      )
      if (revealed && isPostVisible(revealed)) {
        selectPost(revealed, false)
        return revealed
      }
    }
    return selected && isPostVisible(selected) ? selected : null
  }

  const selectOpenedPost = (target: FeedReturnTarget) => {
    clearTimeout(openedPostTimeoutRef.current)
    let attempts = 0

    const trySelect = () => {
      if (feedReturnTargetsRef.current.at(-1) !== target) return

      const path = getCurrentPath()
      if (path === target.destinationPath) {
        const post = getNavigablePosts().find(
          item =>
            item.dataset.keyboardNavigationPost === target.postUri &&
            item.dataset.testid?.startsWith('postThreadItem-by-'),
        )
        if (post) {
          selectPost(post)
          return
        }
      } else if (path !== target.sourcePath) {
        return
      }

      attempts += 1
      if (attempts < 100) {
        openedPostTimeoutRef.current = setTimeout(trySelect, 50)
      }
    }

    openedPostTimeoutRef.current = setTimeout(trySelect)
  }

  /**
   * After pressing an item that reveals more in place, e.g. "Show hidden
   * replies", selects the first thing it revealed, so the selection doesn't
   * get lost with the item that went away.
   */
  const selectRevealedItem = (
    pressed: HTMLElement,
    before: Set<HTMLElement>,
    path: string,
  ) => {
    clearTimeout(revealTimeoutRef.current)
    const pressedTop = pressed.getBoundingClientRect().top
    let attempts = 0

    const trySelect = () => {
      if (getCurrentPath() !== path) return
      // Something else took the selection meanwhile
      if (selectedPostRef.current && selectedPostRef.current !== pressed) return

      const posts = getNavigablePosts()
      const added = posts.filter(post => !before.has(post))
      const revealed =
        added.find(
          post => post.getBoundingClientRect().top >= pressedTop - 1,
        ) ?? added[0]
      const pressedGone = !pressed.isConnected || !isPostVisible(pressed)
      if (revealed) {
        selectPost(revealed, 'ifNeeded')
        return
      }
      if (pressedGone && attempts >= 10) {
        // Nothing new showed up; carry on from where the item was
        const next = posts.find(
          post => post.getBoundingClientRect().top >= pressedTop - 1,
        )
        if (next) selectPost(next, 'ifNeeded')
        return
      }
      attempts += 1
      if (attempts < 40) {
        revealTimeoutRef.current = setTimeout(trySelect, 50)
      }
    }

    revealTimeoutRef.current = setTimeout(trySelect)
  }

  const openSelectedPost = useNonReactiveCallback(() => {
    const selected = getSelectedVisiblePost()
    if (!selected) return false

    if (!selected.dataset.keyboardNavigationPost) {
      const before = new Set(getNavigablePosts())
      const path = getCurrentPath()
      selected.click()
      if (selected.dataset.keyboardNavigationScope === 'chats') {
        clearSelection()
      } else {
        selectRevealedItem(selected, before, path)
      }
      return true
    }

    const href = getPostHref(selected)
    const postUri = selected.dataset.keyboardNavigationPost
    if (!href || !postUri) return false
    if (getCurrentPath() === href) return true

    const returnTarget: FeedReturnTarget = {
      postUri,
      sourcePath: getCurrentPath(),
      destinationPath: href,
      viewportTop: selected.getBoundingClientRect().top,
    }
    feedReturnTargetsRef.current.push(returnTarget)

    if (clickPost(selected)) {
      clearSelection()
      selectOpenedPost(returnTarget)
      return true
    }

    void navigateToPath(href)
    clearSelection()
    selectOpenedPost(returnTarget)
    return true
  })

  const restoreFeedSelection = useNonReactiveCallback(() => {
    clearTimeout(openedPostTimeoutRef.current)
    const targets = feedReturnTargetsRef.current
    const target = targets.at(-1)
    if (!target || getCurrentPath() !== target.sourcePath) return

    let attempts = 0
    const tryRestore = () => {
      if (
        feedReturnTargetsRef.current.at(-1) !== target ||
        getCurrentPath() !== target.sourcePath
      ) {
        return
      }

      const post = getNavigablePosts().find(
        item => item.dataset.keyboardNavigationPost === target.postUri,
      )
      if (post) {
        const offset = post.getBoundingClientRect().top - target.viewportTop
        if (Math.abs(offset) > 1) {
          window.scrollBy({top: offset, behavior: 'auto'})
        }
        selectPost(post, false)
        targets.pop()
        return
      }

      attempts += 1
      if (attempts < 100) {
        restoreTimeoutRef.current = setTimeout(tryRestore, 50)
      }
    }

    restoreTimeoutRef.current = setTimeout(tryRestore)
  })

  const runPostAction = (action: PostAction, dropdown = false) => {
    const selected = getSelectedVisiblePost()
    if (!selected) return false
    if (
      (action === 'media' || action === 'openQuote') &&
      (selected.dataset.keyboardNavigationPost ||
        selected.dataset.keyboardNavigationWarning ||
        selected.dataset.keyboardNavigationScope === 'messages')
    ) {
      return clickPostAction(selected, action)
    }
    if (!selected.dataset.keyboardNavigationPost) return false
    return clickPostAction(selected, action, dropdown)
  }

  const openPostPage = (
    selected: HTMLElement,
    route: NonNullable<
      | ReturnType<typeof getPostAuthorRoute>
      | ReturnType<typeof getPostActivityShortcut>
    >,
  ) => {
    const destinationPath = router.matchName(route.name)?.build(route.params)
    if (!destinationPath) return false
    clearTimeout(openedPostTimeoutRef.current)
    clearTimeout(restoreTimeoutRef.current)
    clearTimeout(revealTimeoutRef.current)
    feedReturnTargetsRef.current.push({
      postUri: selected.dataset.keyboardNavigationPost!,
      sourcePath: getCurrentPath(),
      destinationPath,
      viewportTop: selected.getBoundingClientRect().top,
    })
    clearSelection()
    void navigateToPath(destinationPath)
    return true
  }

  const goTo = useNonReactiveCallback((key: string) => {
    if (!hasSession) return false

    switch (key) {
      case 'h':
        void navigateToPath('/')
        break
      case 'e':
        void navigateToPath('/search')
        break
      case 'n':
        void navigateToPath('/notifications')
        break
      case 'c':
        void navigateToPath('/messages')
        break
      case 'f':
        void navigateToPath('/feeds')
        break
      case 'l':
        void navigateToPath('/lists')
        break
      case 'b':
        void navigateToPath('/saved')
        break
      case 'p':
        if (!currentAccount) return false
        void navigate({name: 'Profile', params: {name: currentAccount.handle}})
        break
      case 's':
        void navigateToPath('/settings')
        break
      default:
        return false
    }

    clearTimeout(openedPostTimeoutRef.current)
    clearTimeout(restoreTimeoutRef.current)
    clearTimeout(revealTimeoutRef.current)
    feedReturnTargetsRef.current = []
    clearSelection()
    return true
  })

  useEffect(() => {
    if (enabled && !dialogOpen) {
      enableScope('global')
    } else {
      disableScope('global')
    }
  }, [dialogOpen, disableScope, enableScope, enabled])

  useEffect(() => {
    if (!enabled && globalScopeActive) disableScope('global')
  }, [disableScope, enabled, globalScopeActive])

  useEffect(() => {
    if (enabled) return

    clearChord()
    clearTimeout(openedPostTimeoutRef.current)
    clearTimeout(restoreTimeoutRef.current)
    clearTimeout(revealTimeoutRef.current)
    feedReturnTargetsRef.current = []
    clearSelection(false)
  }, [enabled, clearSelection])

  useEffect(() => {
    return listenOpenKeyboardShortcuts(dialogControl.open)
  }, [dialogControl.open])

  useEffect(() => {
    const style = document.createElement('style')
    style.dataset.keyboardNavigationStyles = 'true'
    style.textContent = `
      [data-keyboard-navigation-selected="true"] {
        outline: 2px solid ${t.palette.primary_500} !important;
        outline-offset: -2px !important;
        scroll-margin-top: 64px;
      }
      [data-keyboard-navigation-scope][data-keyboard-navigation-selected="true"],
      [data-keyboard-navigation-warning][data-keyboard-navigation-selected="true"],
      [data-keyboard-navigation-reader][data-keyboard-navigation-selected="true"] {
        outline: none !important;
      }
      [data-keyboard-navigation-scope][data-keyboard-navigation-selected="true"]::after,
      [data-keyboard-navigation-warning][data-keyboard-navigation-selected="true"]::after {
        content: '';
        position: absolute;
        inset: 0;
        border: 2px solid ${t.palette.primary_500};
        border-radius: inherit;
        pointer-events: none;
        z-index: 100;
      }
      [data-keyboard-navigation-card]:has([data-keyboard-navigation-selected="true"]) {
        position: relative;
      }
      [data-keyboard-navigation-card]:has([data-keyboard-navigation-selected="true"])::after {
        content: '';
        position: absolute;
        inset: 0;
        border-radius: ${a.rounded_md.borderRadius - 1}px;
        box-shadow: inset 0 0 0 2px ${t.palette.primary_500};
        pointer-events: none;
        z-index: 100;
      }
      [data-keyboard-navigation-card-sharp="true"]:has([data-keyboard-navigation-selected="true"])::after {
        border-radius: 0;
      }
      [data-keyboard-navigation-card] [data-keyboard-navigation-selected="true"] {
        outline: none !important;
      }
      [data-keyboard-navigation-card] [data-keyboard-navigation-selected="true"]::after {
        display: none;
      }
    `
    document.head.appendChild(style)
    return () => style.remove()
  }, [t.palette.primary_500])

  useEffect(() => {
    const consume = (event: KeyboardEvent) => {
      event.preventDefault()
      event.stopPropagation()
      event.stopImmediatePropagation()
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (enabled && handleOverlayNavigation(event)) {
        clearChord()
        return
      }
      // Unlike a click or lightbox dismissal, Tab explicitly moves keyboard focus.
      if (event.key === 'Tab') preferSelectedPostRef.current = false
      const target = event.target
      if (!(target instanceof Element) || shouldIgnoreTarget(target)) {
        clearChord()
        return
      }

      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key

      if (!enabled) {
        if (APP_CHARACTER_KEYS.has(key)) event.stopPropagation()
        return
      }
      if (!globalScopeActive) {
        clearChord()
        return
      }
      const preferPost = key === 'Enter' && preferSelectedPostRef.current
      if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
        clearChord()
        const selected = getSelectedVisiblePost()
        const route = selected && getPostActivityShortcut(selected, event)
        if (route && selected && openPostPage(selected, route)) consume(event)
        return
      }
      if (event.metaKey || event.ctrlKey || event.altKey) {
        clearChord()
        if (
          key === 'Enter' &&
          !event.altKey &&
          !event.shiftKey &&
          !event.repeat &&
          !event.isComposing
        ) {
          const selected = getSelectedVisiblePost()
          if (
            !selected ||
            (!preferPost && isInteractiveTarget(target, selected))
          )
            return
          const href = getPostHref(selected) ?? selected.getAttribute('href')
          if (!href) return
          consume(event)
          window.open(href, '_blank', 'noopener,noreferrer')
        }
        return
      }
      if (event.shiftKey && key !== '?' && !'rqtls'.includes(key)) {
        clearChord()
        return
      }
      if (event.repeat && key !== 'j' && key !== 'k') return

      if (event.shiftKey && key !== '?') {
        clearChord()
        const action = POST_ACTIONS[key]
        if (action && runPostAction(action, true)) consume(event)
        return
      }

      if (pendingChordRef.current === 'g') {
        clearChord()
        consume(event)
        if (key === 'g') {
          clearSelection()
          window.scrollTo({top: 0, behavior: 'instant'})
        } else {
          goTo(key)
        }
        return
      }

      if (key === 'g') {
        consume(event)
        pendingChordRef.current = 'g'
        chordTimeoutRef.current = setTimeout(clearChord, CHORD_TIMEOUT_MS)
        return
      }

      if (key === '?') {
        consume(event)
        dialogControl.open()
        return
      }

      if (key === 'u') {
        consume(event)
        clearSelection()
        emitSoftReset()
        return
      }

      if (key === 'h') {
        const returnTarget = feedReturnTargetsRef.current.at(-1)
        if (returnTarget && getCurrentPath() === returnTarget.destinationPath) {
          consume(event)
          window.history.back()
        } else {
          consume(event)
          clearSelection()
          if (!goBack()) goTo('h')
        }
        return
      }

      if (key === 'Escape') {
        if (!selectedPostRef.current) return
        clearSelection()
        consume(event)
        const last = lastTargetRef.current
        if (!last) return

        // Forget the post even if it scrolls back into view before the next j/k.
        last.resume = new IntersectionObserver(entries => {
          if (lastTargetRef.current !== last) return
          if (entries.some(entry => !entry.isIntersecting)) clearSelection()
        })
        last.resume.observe(last.element)
        return
      }

      if (key === '[' || key === ']') {
        if (switchPageTab(key === ']' ? 1 : -1)) {
          clearSelection()
          consume(event)
        }
        return
      }

      if (key === 'j' || key === 'k') {
        if (moveSelection(key === 'j' ? 1 : -1)) {
          preferSelectedPostRef.current =
            !!selectedPostRef.current?.dataset.keyboardNavigationPost
          consume(event)
        }
        return
      }

      if (key === 'b' || key === 'Enter') {
        const selected = getSelectedVisiblePost()
        if (
          selected &&
          (preferPost || !isInteractiveTarget(target, selected)) &&
          openSelectedPost()
        ) {
          consume(event)
        }
        return
      }

      if (key === 'p') {
        const selected = getSelectedVisiblePost()
        const route = selected && getPostAuthorRoute(selected)
        if (route && selected && openPostPage(selected, route)) consume(event)
        return
      }

      if (
        key === 'm' &&
        (target.closest('[data-testid="postVideoFocusTarget"]') ||
          document.fullscreenElement)
      ) {
        return
      }

      const postAction = POST_ACTIONS[key]
      if (postAction && runPostAction(postAction)) consume(event)
    }

    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('popstate', restoreFeedSelection)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('popstate', restoreFeedSelection)
      clearChord()
      clearTimeout(openedPostTimeoutRef.current)
      clearTimeout(restoreTimeoutRef.current)
      clearTimeout(revealTimeoutRef.current)
    }
  }, [
    currentAccount,
    dialogControl,
    enabled,
    globalScopeActive,
    hasSession,
    restoreFeedSelection,
    goTo,
    openSelectedPost,
    moveSelection,
    clearSelection,
  ])

  useEffect(() => {
    return () => {
      clearSelection(false)
    }
  }, [clearSelection])

  return (
    <>
      <KeyboardShortcutsDialog
        control={dialogControl}
        onOpen={() => setDialogOpen(true)}
        onClose={() => setDialogOpen(false)}
      />
      <View
        accessibilityLiveRegion="polite"
        style={[
          a.absolute,
          {
            width: 1,
            height: 1,
            overflow: 'hidden',
            opacity: 0,
          },
        ]}>
        <Text>{enabled ? announcement : ''}</Text>
      </View>
    </>
  )
}

function shouldIgnoreTarget(target: Element) {
  return Boolean(
    target.closest(
      'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="searchbox"], [role="slider"], [role="spinbutton"], [role="menu"], [role="menuitem"], [role="listbox"], [role="option"], [role="dialog"], [aria-modal="true"]',
    ),
  )
}

function isInteractiveTarget(target: Element, selected: HTMLElement) {
  const interactive = target.closest(
    'a, button, [role="button"], [role="link"], [role="menuitem"], [role="option"]',
  )
  return Boolean(interactive && interactive !== selected)
}
