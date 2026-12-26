import {useRef, useState} from 'react'
import {type TextInput, View} from 'react-native'
import {useSift} from '@bsky.app/sift'
import {
  CommonActions,
  StackActions,
  useNavigation,
} from '@react-navigation/native'

import {mergeRefs} from '#/lib/merge-refs'
import {makeProfileLink} from '#/lib/routes/links'
import {parseSearchLink} from '#/lib/routes/searchLink'
import {type NavigationProp} from '#/lib/routes/types'
import {atoms as a} from '#/alf'
import {
  Autocomplete as AutocompleteBase,
  type AutocompleteItem,
} from '#/components/Autocomplete'
import {useSearchAutocomplete} from '#/components/Autocomplete/useTopicAutocomplete'
import {SearchInput} from '#/components/forms/SearchInput'
import {router} from '#/routes'

export function DesktopSearch() {
  const navigation = useNavigation<NavigationProp>()
  const [active, setActive] = useState(false)
  const [query, setQuery] = useState<string>('')
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null)
  const showResults = active && !!query.length

  const sift = useSift({
    offset: a.p_sm.padding,
    placement: 'bottom',
  })

  const onFocus = () => {
    if (query.length) setActive(true)
  }

  const onBlur = () => {
    setActive(false)
  }

  const onChangeText = (text: string) => {
    setQuery(text)
    if (!active) {
      setActive(true)
    }
  }

  const onClearText = () => {
    setQuery('')
    setActive(false)
  }

  const onSubmit = () => {
    if (!query.length) return
    onClearText()
    inputRef.current?.blur()
    navigation.dispatch(StackActions.push('Search', {q: query}))
  }

  const onSelect = (item: AutocompleteItem) => {
    if (item.type === 'tag' || item.type === 'emoji') return
    onClearText()
    inputRef.current?.blur()
    if (item.type === 'profile') {
      const [screen, params] = router.matchPath(makeProfileLink(item.profile))
      navigation.dispatch(CommonActions.navigate(screen, params))
    } else if (item.type === 'search') {
      navigation.navigate('Search', {q: item.value})
    } else if (item.type === 'topic') {
      navigation.navigate('TopicFeed', {value: item.value})
    } else if (item.type === 'open-link') {
      const link = parseSearchLink(item.value)
      if (link) {
        navigation.dispatch(StackActions.push(link.screen, link.params))
      }
    }
  }

  return (
    <View collapsable={false} ref={sift.refs.setAnchor}>
      <SearchInput
        hotkey
        value={query}
        onFocus={onFocus}
        onBlur={onBlur}
        onChangeText={onChangeText}
        onClearText={onClearText}
        onSubmitEditing={onSubmit}
        {...sift.targetProps}
        ref={mergeRefs([sift.targetProps.ref, inputRef])}
      />
      {showResults && (
        <Inner
          query={query}
          sift={sift}
          onSelect={onSelect}
          onDismiss={() => setActive(false)}
        />
      )}
    </View>
  )
}

function Inner({
  query,
  sift,
  onSelect,
  onDismiss,
}: {
  query: string
  sift: ReturnType<typeof useSift>
  onSelect: (item: AutocompleteItem) => void
  onDismiss: () => void
}) {
  const items = useSearchAutocomplete(query)

  return items && items.length ? (
    <AutocompleteBase
      sift={sift}
      data={items}
      onSelect={onSelect}
      onDismiss={onDismiss}
    />
  ) : null
}
