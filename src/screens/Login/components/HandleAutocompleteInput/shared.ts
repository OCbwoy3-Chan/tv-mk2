import {type ComponentRef, type ComponentType, type RefObject} from 'react'
import {type TextInput} from 'react-native'

import {isValidDomain} from '#/lib/strings/url-helpers'
import {type AutocompleteItem} from '#/components/Autocomplete'
import {type Props as SVGIconProps} from '#/components/icons/common'

/** Never send emails, DIDs, or service URLs to profile search. */
export function shouldSuggestLoginHandles(text: string) {
  return /^@?[a-z0-9.-]+$/i.test(text.trim())
}

/**
 * Sift accepts the first result on Enter. A complete domain must never
 * default to a different account, even while old results are still visible.
 */
export function loginSuggestions(text: string, items: AutocompleteItem[]) {
  const handle = text.trim().replace(/^@/, '').toLowerCase()
  if (!handle.includes('.')) return items

  const matches = items.filter(
    item =>
      item.type === 'profile' &&
      item.profile.handle.toLowerCase().startsWith(handle),
  )
  const exact = matches.find(
    item =>
      item.type === 'profile' && item.profile.handle.toLowerCase() === handle,
  )
  if (exact) return [exact, ...matches.filter(item => item !== exact)]
  return isValidDomain(handle) ? [] : matches
}

export type HandleAutocompleteInputProps = {
  initialValue?: string
  onValueChange: (value: string) => void
  onSubmit?: () => void
  onSubmitEditing?: () => void
  /** When true (default), selecting a suggestion triggers onSubmit. */
  submitOnSelect?: boolean
  editable?: boolean
  autoFocus?: boolean
  testID?: string
  label: string
  placeholder?: string | null
  accessibilityHint?: string
  icon?: ComponentType<SVGIconProps>
  isInvalid?: boolean
  returnKeyType?: 'next' | 'done'
  inputRef?: RefObject<ComponentRef<typeof TextInput> | null>
  /** When false, suppresses the typeahead dropdown (e.g. when input looks like email). */
  showAutocomplete?: boolean
  onFocus?: () => void
  onBlur?: () => void
}
