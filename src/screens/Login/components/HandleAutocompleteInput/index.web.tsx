import {useEffect, useRef, useState} from 'react'
import {View} from 'react-native'
import {useSift} from '@bsky.app/sift'
import {useLingui} from '@lingui/react/macro'

import {mergeRefs} from '#/lib/merge-refs'
import {profileIdentifier} from '#/lib/strings/handles'
import {atoms as a, native} from '#/alf'
import {
  Autocomplete,
  type AutocompleteItem,
  useAutocomplete,
} from '#/components/Autocomplete'
import * as TextField from '#/components/forms/TextField'
import {At_Stroke2_Corner0_Rounded as At} from '#/components/icons/At'
import {
  type HandleAutocompleteInputProps,
  loginSuggestions,
  shouldSuggestLoginHandles,
} from './shared'

/**
 * Web: typed results float in a Sift dropdown anchored to the input (matching
 * the search bar). See index.native.tsx for the native overlay variant.
 */
export function HandleAutocompleteInput({
  initialValue = '',
  onValueChange,
  onSubmit,
  onSubmitEditing,
  submitOnSelect = true,
  editable = true,
  autoFocus,
  testID = 'loginUsernameInput',
  label,
  placeholder,
  accessibilityHint,
  icon: Icon = At,
  isInvalid,
  returnKeyType = 'done',
  inputRef,
  showAutocomplete = true,
  onFocus: onFocusProp,
  onBlur: onBlurProp,
}: HandleAutocompleteInputProps) {
  const {t: l} = useLingui()
  const [text, setText] = useState(initialValue)
  const [active, setActive] = useState(false)
  const blurTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const sift = useSift({
    offset: a.p_xs.padding,
    placement: 'bottom-start',
    dynamicWidth: true,
  })

  const showResults =
    showAutocomplete && active && shouldSuggestLoginHandles(text)

  const {items: results} = useAutocomplete({
    type: 'profile',
    query: showResults ? text : '',
    limit: 8,
  })

  const items = loginSuggestions(text, results)

  const onChangeText = (value: string) => {
    setText(value)
    onValueChange(value)
    /*
     * Only open after the user types - focusing a prefilled handle (e.g. from
     * account switch) should not immediately expand suggestions.
     */
    setActive(value.trim().length > 0)
  }

  // Tab should move focus, not accept a suggestion or start OAuth.
  const input = sift.elements.input as HTMLInputElement | null
  useEffect(() => {
    if (!input) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Tab') event.stopPropagation()
    }
    input.addEventListener('keydown', onKeyDown, true)
    return () => input.removeEventListener('keydown', onKeyDown, true)
  }, [input])

  const submitTyped = () => {
    setActive(false)
    if (onSubmitEditing) onSubmitEditing()
    else onSubmit?.()
  }

  const onSelect = (item: AutocompleteItem) => {
    if (item.type !== 'profile') return
    if (
      item.profile.handle.toLowerCase() ===
      text.trim().replace(/^@/, '').toLowerCase()
    ) {
      submitTyped()
      return
    }

    if (blurTimeoutRef.current) {
      clearTimeout(blurTimeoutRef.current)
      blurTimeoutRef.current = null
    }

    const identifier = profileIdentifier(item.profile)
    setText(identifier)
    onValueChange(identifier)
    setActive(false)
    sift.elements.input?.blur()
    if (submitOnSelect) {
      onSubmit?.()
    } else {
      onSubmitEditing?.()
    }
  }

  const onFocus = () => {
    if (blurTimeoutRef.current) {
      clearTimeout(blurTimeoutRef.current)
      blurTimeoutRef.current = null
    }
    onFocusProp?.()
  }

  const onBlur = () => {
    onBlurProp?.()
    blurTimeoutRef.current = setTimeout(() => {
      setActive(false)
      blurTimeoutRef.current = null
    }, 150)
  }

  const {ref: siftInputRef, ...siftA11yProps} = sift.targetProps

  return (
    <View
      collapsable={false}
      ref={sift.refs.setAnchor}
      style={[a.relative, a.z_20, native({overflow: 'visible'})]}
      onLayout={() => void sift.updatePosition()}>
      <TextField.Root isInvalid={isInvalid}>
        <TextField.Icon icon={Icon} />
        <TextField.Input
          testID={testID}
          label={label}
          placeholder={placeholder}
          inputRef={mergeRefs([siftInputRef, inputRef])}
          {...siftA11yProps}
          autoCapitalize="none"
          autoFocus={autoFocus}
          autoCorrect={false}
          autoComplete="username"
          returnKeyType={returnKeyType}
          textContentType="username"
          value={text}
          onChangeText={onChangeText}
          onFocus={onFocus}
          onBlur={onBlur}
          onSubmitEditing={submitTyped}
          blurOnSubmit={false}
          editable={editable}
          accessibilityHint={
            accessibilityHint ?? l`Enter your handle (e.g. alice.bsky.social)`
          }
        />
      </TextField.Root>
      {showResults && items.length > 0 ? (
        <Autocomplete
          key={text}
          sift={sift}
          data={items}
          onSelect={onSelect}
          onDismiss={() => setActive(false)}
        />
      ) : null}
    </View>
  )
}
