import {useState} from 'react'

import {useDebouncedValue} from '#/lib/hooks/useDebouncedValue'
import {topicKey} from '#/lib/strings/topics'
import {useSearchTopicsQuery} from '#/state/queries/search-topics'
import {Features, useAnalytics} from '#/analytics'
import {app} from '#/lexicons'
import {type AutocompleteItem, type AutocompleteTopic} from './types'
import {useAutocomplete} from './useAutocomplete'

export function useTopicAutocomplete(query: string): AutocompleteTopic[] {
  const ax = useAnalytics()
  const q = query.trim()
  const debounced = useDebouncedValue(q, 250)
  const [keepPreviousResults, setKeepPreviousResults] = useState(false)
  const showTopics =
    ax.features.enabled(Features.TopicsEnable) &&
    !!q &&
    app.bsky.feed.post.topic.matches({value: q})
  const queryReady = showTopics && q === debounced
  const results = useSearchTopicsQuery(debounced, queryReady, {
    limit: 6,
    keepPreviousResults,
  })

  // Clearing the input ends retention until the next search has its own data.
  if (!q && keepPreviousResults) {
    setKeepPreviousResults(false)
  } else if (queryReady && results.isSuccess && !keepPreviousResults) {
    setKeepPreviousResults(true)
  }

  const topics =
    showTopics && (queryReady || keepPreviousResults) && !results.isError
      ? (results.data ?? [])
      : []

  return topics.map(({value, postCount}, index) => ({
    key: `topic-${topicKey(value)}`,
    type: 'topic',
    value,
    postCount,
    trending: false,
    startsSection: index === 0,
    endsSection: index === topics.length - 1,
  }))
}

export function useSearchAutocomplete(query: string): AutocompleteItem[] {
  const {items} = useAutocomplete({
    type: 'profile',
    query,
    showSearchFallback: true,
  })
  const topics = useTopicAutocomplete(query)
  if (!topics.length) return items

  // useAutocomplete provides both actions immediately, even while profiles load.
  const actions = items[1]?.type === 'open-link' ? 2 : 1
  return [...items.slice(0, actions), ...topics, ...items.slice(actions)]
}
