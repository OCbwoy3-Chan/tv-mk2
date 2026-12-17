import {useCallback, useEffect, useState} from 'react'
import {AtUri} from '@atproto/api'
import {TID} from '@atproto/common-web'
import {
  type InfiniteData,
  type QueryKey,
  queryOptions,
  useInfiniteQuery,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'

import {createLimit} from '#/lib/async/limit'
import {themeRecordSchema} from '#/state/persisted/schema'
import {useConstellationInstance} from '#/state/preferences/constellation-instance'
import {useSlingshotInstance} from '#/state/preferences/slingshot-instance'
import {STALE} from '#/state/queries'
import {createQueryKey} from '#/state/queries/util'
import {useAgent, useSession} from '#/state/session'
import {pdsAgent} from '#/state/session/agent'
import {useSetThemePrefs, useThemePrefs} from '#/state/shell'
import {useMaterialYouPalette} from '#/alf/util/materialYou'
import {IS_WEB} from '#/env'
import {DEFAULT_ACTIVE_THEME, FEATURED_THEMES} from './catalog'
import {materialYouStyleForSet, resolveMaterialYouRecord} from './materialYou'
import {
  type ActiveTheme,
  FEATURED_THEME_COLLECTION_URIS,
  getColorSets,
  isHueTheme,
  isMaterialYouTheme,
  isSupportedTheme,
  SAVED_THEME_COLLECTION,
  type SavedThemeRecord,
  THEME_COLLECTION,
  THEME_GROUP_COLLECTION,
  THEME_GROUP_ITEM_COLLECTION,
  themeAuthor,
  type ThemeCollectionItemRecord,
  type ThemeCollectionRecord,
  type ThemeCollectionView,
  themeColorsChanged,
  type ThemeMode,
  type ThemeRecord,
  type ThemeView,
} from './types'

type RepoRecord = {uri: string; cid: string; value: unknown}
type ThemeAgent = ReturnType<typeof useAgent>

async function getPublicRecord(
  slingshot: string,
  params: {repo: string; collection: string; rkey: string},
) {
  const url = new URL('/xrpc/com.atproto.repo.getRecord', slingshot)
  url.searchParams.set('repo', params.repo)
  url.searchParams.set('collection', params.collection)
  url.searchParams.set('rkey', params.rkey)
  const response = await fetch(url, {headers: {accept: 'application/json'}})
  if (!response.ok) {
    throw new Error(`Slingshot getRecord failed: ${response.status}`)
  }
  const data = (await response.json()) as RepoRecord
  return {data}
}

async function listCollectionItemLinks(
  constellation: string,
  collectionUri: string,
) {
  const links: Array<{did: string; collection: string; rkey: string}> = []
  let cursor: string | null = null
  do {
    const url = new URL('/links', constellation)
    url.searchParams.set('target', collectionUri)
    url.searchParams.set('collection', THEME_GROUP_ITEM_COLLECTION)
    url.searchParams.set('path', '.collection')
    if (cursor) url.searchParams.set('cursor', cursor)
    const response = await fetch(url, {headers: {accept: 'application/json'}})
    if (!response.ok) {
      throw new Error(`Constellation links failed: ${response.status}`)
    }
    const data = (await response.json()) as {
      linking_records?: Array<{did: string; collection: string; rkey: string}>
      cursor?: string | null
    }
    links.push(...(data.linking_records ?? []))
    cursor = data.cursor ?? null
  } while (cursor)
  return links
}

function isThemeRecord(value: unknown): value is ThemeRecord {
  return themeRecordSchema.safeParse(value).success
}

function isSavedThemeRecord(value: unknown): value is SavedThemeRecord {
  if (!value || typeof value !== 'object') return false
  const record = value as Partial<SavedThemeRecord>
  return Boolean(record.subject?.uri && isThemeRecord(record.snapshot))
}

function isThemeCollectionRecord(
  value: unknown,
): value is ThemeCollectionRecord {
  if (!value || typeof value !== 'object') return false
  const record = value as Partial<ThemeCollectionRecord>
  return (
    typeof record.name === 'string' &&
    typeof record.createdAt === 'string' &&
    (record.description === undefined || typeof record.description === 'string')
  )
}

function isThemeCollectionItemRecord(
  value: unknown,
): value is ThemeCollectionItemRecord {
  if (!value || typeof value !== 'object') return false
  const record = value as Partial<ThemeCollectionItemRecord>
  return Boolean(
    record.subject?.uri &&
    record.subject.cid &&
    record.collection &&
    typeof record.createdAt === 'string',
  )
}

async function getTheme(
  slingshot: string,
  repo: string,
  rkey: string,
  collections = [THEME_COLLECTION],
): Promise<ThemeView> {
  let lastError: unknown
  for (const collection of collections) {
    try {
      const response = await getPublicRecord(slingshot, {
        repo,
        collection,
        rkey,
      })
      if (
        !isThemeRecord(response.data.value) ||
        !isSupportedTheme(response.data.value)
      ) {
        throw new Error('Invalid or unsupported theme')
      }
      return {
        uri: response.data.uri,
        cid: response.data.cid,
        author: themeAuthor(response.data.uri),
        record: response.data.value,
        source: 'own',
      }
    } catch (error) {
      lastError = error
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Theme not found')
}

async function getThemeCollection(
  slingshot: string,
  constellation: string,
  collectionUri: string,
): Promise<ThemeCollectionView> {
  const collection = new AtUri(collectionUri)
  const collectionResponse = await getPublicRecord(slingshot, {
    repo: collection.hostname,
    collection: THEME_GROUP_COLLECTION,
    rkey: collection.rkey,
  })
  if (!isThemeCollectionRecord(collectionResponse.data.value)) {
    throw new Error('Invalid theme collection')
  }
  const canonicalCollectionUri = collectionResponse.data.uri
  const itemLinks = await listCollectionItemLinks(
    constellation,
    canonicalCollectionUri,
  )
  // Backlinks are public; only the curator can add items to this collection.
  const owner = themeAuthor(canonicalCollectionUri)
  const limit = createLimit(8)
  const itemRecords = await Promise.all(
    itemLinks
      .filter(link => link.did === owner)
      .map(link =>
        limit(async () => {
          const response = await getPublicRecord(slingshot, {
            repo: owner,
            collection: THEME_GROUP_ITEM_COLLECTION,
            rkey: link.rkey,
          }).catch(() => undefined)
          return response?.data.value
        }),
      ),
  )
  const items = itemRecords
    .filter(isThemeCollectionItemRecord)
    .filter(
      item =>
        item.collection === collectionUri ||
        item.collection === canonicalCollectionUri,
    )
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))

  const subjects = new Set(items.map(item => item.subject.uri))
  const themes = await Promise.all(
    Array.from(subjects, uri =>
      limit(async () => {
        try {
          const subject = new AtUri(uri)
          if (subject.collection !== THEME_COLLECTION || !subject.rkey) return
          const theme = await getTheme(
            slingshot,
            subject.hostname,
            subject.rkey,
          )
          return {...theme, source: 'featured' as const}
        } catch {
          // A removed or unsupported theme should not hide the rest.
          return
        }
      }),
    ),
  )
  const seen = new Set<string>()
  const uniqueThemes: ThemeView[] = []
  for (const theme of themes) {
    if (!theme || seen.has(theme.uri)) continue
    seen.add(theme.uri)
    uniqueThemes.push(theme)
  }
  return {
    uri: collectionUri,
    name: collectionResponse.data.value.name,
    description: collectionResponse.data.value.description,
    themes: uniqueThemes,
  }
}

const useThemeCollectionQueryKey = 'witchsky-theme-collection'

function themeCollectionOptions(
  slingshot: string,
  constellation: string,
  uri: string,
) {
  return queryOptions({
    queryKey: createQueryKey(useThemeCollectionQueryKey, {
      slingshot,
      constellation,
      uri,
    }),
    queryFn: () => getThemeCollection(slingshot, constellation, uri),
    staleTime: STALE.MINUTES.ONE,
    retry: false,
  })
}

export function useThemeCollectionQuery(name: string, rkey: string) {
  const slingshot = useSlingshotInstance()
  const constellation = useConstellationInstance()
  const uri = `at://${name}/${THEME_GROUP_COLLECTION}/${rkey}`
  return useQuery(themeCollectionOptions(slingshot, constellation, uri))
}

export function useFeaturedThemeCollections(mode: ThemeMode) {
  const slingshot = useSlingshotInstance()
  const constellation = useConstellationInstance()
  return useQueries({
    queries: FEATURED_THEME_COLLECTION_URIS[mode].map(uri =>
      themeCollectionOptions(slingshot, constellation, uri),
    ),
  })
}

async function listRecords(
  agent: ThemeAgent,
  repo: string,
  collection: string,
) {
  try {
    const response = await agent.com.atproto.repo.listRecords({
      repo,
      collection,
      limit: 100,
      reverse: true,
    })
    return response.data.records as RepoRecord[]
  } catch {
    return []
  }
}

export function useThemeRecord(repo?: string, rkey?: string) {
  const slingshot = useSlingshotInstance()
  return useQuery({
    queryKey: ['witchsky-theme', slingshot, repo, rkey],
    enabled: Boolean(repo && rkey),
    queryFn: () => getTheme(slingshot, repo!, rkey!),
  })
}

type AccountThemesPage = {items: ThemeView[]; cursor?: string}

const useAccountThemesQueryKey = 'witchsky-account-themes'

export function useAccountThemesQuery() {
  const agent = useAgent()
  const {currentAccount} = useSession()
  return useInfiniteQuery<
    AccountThemesPage,
    Error,
    InfiniteData<AccountThemesPage>,
    QueryKey,
    string | undefined
  >({
    queryKey: createQueryKey(useAccountThemesQueryKey, {
      repo: currentAccount?.did,
    }),
    enabled: Boolean(currentAccount),
    staleTime: STALE.MINUTES.ONE,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: page => page.cursor,
    queryFn: async ({pageParam}) => {
      const response = await pdsAgent(agent).com.atproto.repo.listRecords({
        repo: agent.assertDid,
        collection: THEME_COLLECTION,
        limit: 100,
        reverse: true,
        cursor: pageParam,
      })
      const items: ThemeView[] = []
      for (const item of response.data.records) {
        if (!isThemeRecord(item.value) || !isSupportedTheme(item.value))
          continue
        items.push({
          uri: item.uri,
          cid: item.cid,
          author: agent.assertDid,
          record: item.value,
          source: 'own',
        })
      }
      return {items, cursor: response.data.cursor}
    },
  })
}

export function useThemeLibrary() {
  const agent = useAgent()
  const {currentAccount} = useSession()
  const repo = currentAccount?.did
  return useQuery({
    queryKey: createQueryKey('witchsky-theme-library', {repo}),
    enabled: Boolean(repo),
    queryFn: async () => {
      const [themes, saved] = await Promise.all([
        repo ? listRecords(agent, repo, THEME_COLLECTION) : [],
        repo ? listRecords(agent, repo, SAVED_THEME_COLLECTION) : [],
      ])
      const own: ThemeView[] = themes
        .filter(item => isThemeRecord(item.value))
        .filter(item => isSupportedTheme(item.value as ThemeRecord))
        .map(item => ({
          uri: item.uri,
          cid: item.cid,
          author: repo!,
          record: item.value as ThemeRecord,
          source: 'own',
        }))
      const savedThemes: ThemeView[] = saved
        .filter(item => isSavedThemeRecord(item.value))
        .filter(item =>
          isSupportedTheme((item.value as SavedThemeRecord).snapshot),
        )
        .map(item => {
          const value = item.value as SavedThemeRecord
          return {
            uri: value.subject.uri,
            cid: value.subject.cid,
            author: themeAuthor(value.subject.uri),
            record: value.snapshot,
            source: 'saved',
            savedRecordUri: item.uri,
          }
        })
      const seen = new Set<string>()
      const uniqueSavedThemes = savedThemes.filter(theme => {
        if (seen.has(theme.uri)) return false
        seen.add(theme.uri)
        return true
      })
      return {own, saved: uniqueSavedThemes}
    },
  })
}

export function usePublishTheme() {
  const agent = useAgent()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      record,
      rkey,
    }: {
      record: ThemeRecord
      rkey?: string
    }) => {
      const result = await pdsAgent(agent).com.atproto.repo.putRecord({
        repo: agent.assertDid,
        collection: THEME_COLLECTION,
        rkey: rkey ?? TID.nextStr(),
        record,
        validate: false,
      })
      return result.data
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({queryKey: ['witchsky-theme-library']}),
        queryClient.invalidateQueries({queryKey: [useAccountThemesQueryKey]}),
        queryClient.invalidateQueries({queryKey: ['witchsky-theme']}),
        queryClient.invalidateQueries({queryKey: [useThemeCollectionQueryKey]}),
      ])
    },
  })
}

export function useDeleteTheme() {
  const agent = useAgent()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (rkey: string) =>
      pdsAgent(agent).com.atproto.repo.deleteRecord({
        repo: agent.assertDid,
        collection: THEME_COLLECTION,
        rkey,
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({queryKey: ['witchsky-theme-library']}),
        queryClient.invalidateQueries({queryKey: [useAccountThemesQueryKey]}),
        queryClient.invalidateQueries({queryKey: ['witchsky-theme']}),
        queryClient.invalidateQueries({queryKey: [useThemeCollectionQueryKey]}),
      ])
    },
  })
}

export function useSaveTheme() {
  const agent = useAgent()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (theme: ThemeView) => {
      const saved = await listRecords(
        agent,
        agent.assertDid,
        SAVED_THEME_COLLECTION,
      )
      const existing = saved.find(item => {
        const value = item.value as Partial<SavedThemeRecord>
        return value.subject?.uri === theme.uri
      })
      const existingUri = existing ? new AtUri(existing.uri) : undefined
      const record: SavedThemeRecord = {
        $type: SAVED_THEME_COLLECTION,
        subject: {uri: theme.uri, cid: theme.cid},
        snapshot: theme.record,
        createdAt: new Date().toISOString(),
      }
      return pdsAgent(agent).com.atproto.repo.putRecord({
        repo: agent.assertDid,
        collection: SAVED_THEME_COLLECTION,
        rkey: existingUri?.rkey ?? TID.nextStr(),
        record,
        validate: false,
      })
    },
    onSuccess: () =>
      queryClient.invalidateQueries({queryKey: ['witchsky-theme-library']}),
  })
}

export function useApplyTheme() {
  const agent = useAgent()
  const {currentAccount} = useSession()
  const materialPalette = useMaterialYouPalette()
  const {activeTheme, material3Accent} = useThemePrefs()
  const {setActiveTheme, setHue, setMaterial3Accent, setMaterial3Style} =
    useSetThemePrefs()
  const saveTheme = useSaveTheme()
  const slingshot = useSlingshotInstance()

  return useCallback(
    (
      theme: ThemeView,
      colorSet = getColorSets(theme.record)[0]?.name,
      hue = 0,
    ) => {
      if (!colorSet) return
      if (isMaterialYouTheme(theme.record)) {
        const style = materialYouStyleForSet(colorSet)
        setMaterial3Accent(theme.record.special.accent)
        if (style) setMaterial3Style(style)
      }
      if (!isHueTheme(theme.record)) setHue(0)
      const previous = activeTheme ?? DEFAULT_ACTIVE_THEME
      setActiveTheme({
        ...previous,
        [theme.record.mode]: {
          ...theme,
          colorSet,
          hue: isHueTheme(theme.record) ? hue : undefined,
        },
      })
      if (currentAccount) {
        saveTheme.mutate(theme)
        const pairUri = theme.record.recommendedPair
        const pairAccent = isMaterialYouTheme(theme.record)
          ? theme.record.special.accent
          : material3Accent
        const savePair = (pair: ThemeView) =>
          saveTheme.mutate({
            ...pair,
            record: resolveMaterialYouRecord(
              pair.record,
              materialPalette,
              pairAccent,
              IS_WEB,
            ),
          })
        if (pairUri) {
          void (async () => {
            try {
              const builtin = FEATURED_THEMES.find(item => item.uri === pairUri)
              if (builtin) {
                savePair(builtin)
                return
              }
              const parsed = new AtUri(pairUri)
              if (parsed.collection !== THEME_COLLECTION) {
                return
              }
              const pair = await getTheme(
                slingshot,
                parsed.hostname,
                parsed.rkey,
                [parsed.collection],
              )
              savePair(pair)
            } catch {}
          })()
        }
      }
    },
    [
      activeTheme,
      agent,
      currentAccount,
      material3Accent,
      materialPalette,
      saveTheme,
      setActiveTheme,
      setHue,
      setMaterial3Accent,
      setMaterial3Style,
      slingshot,
    ],
  )
}

export function useUnsaveTheme() {
  const agent = useAgent()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (savedRecordUri: string) =>
      pdsAgent(agent).com.atproto.repo.deleteRecord({
        repo: agent.assertDid,
        collection: new AtUri(savedRecordUri).collection,
        rkey: new AtUri(savedRecordUri).rkey,
      }),
    onSuccess: () =>
      queryClient.invalidateQueries({queryKey: ['witchsky-theme-library']}),
  })
}

/** Polls only the active upstream record and reports a CID mismatch. */
export function useThemeUpdate(active?: ActiveTheme['light']) {
  const slingshot = useSlingshotInstance()
  const [update, setUpdate] = useState<ThemeView>()
  useEffect(() => {
    if (!active?.uri.startsWith('at://') || active.cid.startsWith('builtin-')) {
      setUpdate(undefined)
      return
    }
    setUpdate(undefined)
    let cancelled = false
    const parsed = new AtUri(active.uri)
    const check = async () => {
      try {
        const response = await getPublicRecord(slingshot, {
          repo: parsed.hostname,
          collection: parsed.collection,
          rkey: parsed.rkey,
        })
        if (
          !cancelled &&
          response.data.cid &&
          response.data.cid !== active.cid &&
          isThemeRecord(response.data.value) &&
          themeColorsChanged(active.record, response.data.value)
        ) {
          setUpdate({
            uri: response.data.uri,
            cid: response.data.cid,
            author: parsed.hostname,
            record: response.data.value,
            source: 'saved',
          })
        } else if (!cancelled) {
          setUpdate(undefined)
        }
      } catch {
        /* The saved snapshot remains usable while its upstream is unavailable. */
      }
    }
    void check()
    const interval = setInterval(() => void check(), 5 * 60 * 1000)
    return () => {
      cancelled = true
      clearInterval(interval)
    }
  }, [active, slingshot])
  return update
}

export function useActiveThemeUpdate(active?: ActiveTheme):
  | {
      mode: ThemeMode
      theme: ThemeView
    }
  | undefined {
  const light = useThemeUpdate(active?.light)
  const dark = useThemeUpdate(active?.dark)
  return light
    ? {mode: 'light', theme: light}
    : dark
      ? {mode: 'dark', theme: dark}
      : undefined
}
