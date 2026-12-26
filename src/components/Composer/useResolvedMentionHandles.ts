import {type RichText} from '@bsky/sdk/richtext'
import {useQueries} from '@tanstack/react-query'

import {useDebouncedValue} from '#/lib/hooks/useDebouncedValue'
import {useUnstableProfileViewCache} from '#/state/queries/profile'
import {resolvedDidQueryOptions} from '#/state/queries/resolve-uri'
import {useAppviewClient} from '#/state/session'

/** Only color typed mentions that resolve, even if typeahead has no match. */
export function useResolvedMentionHandles(richtext: RichText) {
  const client = useAppviewClient()
  const {getUnstableProfile} = useUnstableProfileViewCache()
  const handles = new Set<string>()
  for (const segment of richtext.segments()) {
    const handle = segment.mention?.did
    if (handle && !handle.startsWith('did:')) handles.add(handle.toLowerCase())
  }
  // Debounce changes to the handles, not unrelated typing in the post.
  const key = useDebouncedValue([...handles].join(' '), 300)
  const pending = key ? key.split(' ') : []
  return useQueries({
    queries: pending.map(handle => ({
      ...resolvedDidQueryOptions(client, getUnstableProfile, handle),
      retry: false,
    })),
    combine: results =>
      pending.filter(
        (_, i) => results[i].isSuccess && results[i].data?.startsWith('did:'),
      ),
  })
}
