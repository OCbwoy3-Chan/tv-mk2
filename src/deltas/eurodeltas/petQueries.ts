import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query'
import {CID} from 'multiformats/cid'

import {uploadBlob} from '#/lib/api/upload-blob'
import {createQueryKey} from '#/state/queries/util'
import {usePdsClient, usePdsServiceUrl, useSession} from '#/state/session'
import {
  getPdsServiceUrlFromIdentityInfo,
  resolveIdentityUsingAppView,
} from '#/state/session/identity-resolver'
import {useDeltasPreferences} from '#/deltas/preferences'
import {com} from '#/lexicons'
import {
  CATALOG,
  CATALOG_DID,
  catalogRecord,
  PET,
  type PetEntry,
  petRecord,
  sheetUrl,
} from './petData'

export function useEurodeltasAvailable() {
  const {hasSession} = useSession()
  const {euroskyMigrationMode} = useDeltasPreferences()
  return hasSession && euroskyMigrationMode
}

async function readRecord(pds: string, did: string, collection: string, signal?: AbortSignal) {
  const url = new URL('/xrpc/com.atproto.repo.getRecord', pds)
  url.searchParams.set('repo', did)
  url.searchParams.set('collection', collection)
  url.searchParams.set('rkey', 'self')
  const response = await fetch(url.toString(), {signal, cache: 'no-store'})
  const result = (await response.json()) as {error?: unknown; cid?: unknown; value?: unknown} | null
  if (!response.ok) {
    if (result?.error === 'RecordNotFound') return null
    throw new Error('Could not read the pet record')
  }
  if (typeof result?.cid !== 'string') throw new Error('Missing record CID')
  return {cid: result.cid, value: result.value}
}

export function usePetCatalog() {
  const available = useEurodeltasAvailable()
  return useQuery({
    queryKey: createQueryKey('eurodeltasPetCatalog', {did: CATALOG_DID}),
    enabled: available,
    staleTime: 5 * 60_000,
    async queryFn({signal}) {
      const identity = await resolveIdentityUsingAppView(CATALOG_DID, signal)
      const pds = getPdsServiceUrlFromIdentityInfo(identity)
      if (!pds || new URL(pds).protocol !== 'https:') throw new Error('Catalog PDS unavailable')
      const result = await readRecord(pds, CATALOG_DID, CATALOG, signal)
      return result ? {pds, pets: catalogRecord.parse(result.value).pets} : null
    },
  })
}

function ownPetKey(did?: string, pds?: string) {
  return createQueryKey('eurodeltasOwnPet', {did, pds})
}

export function useOwnPet() {
  const available = useEurodeltasAvailable()
  const did = useSession().currentAccount?.did
  const pds = usePdsServiceUrl()
  return useQuery({
    queryKey: ownPetKey(did, pds),
    enabled: available && !!did && !!pds,
    staleTime: 60_000,
    async queryFn({signal}) {
      if (!did || !pds) throw new Error('Account PDS unavailable')
      const result = await readRecord(pds, did, PET, signal)
      return result ? petRecord.parse(result.value) : null
    },
  })
}

export function useSavePet() {
  const available = useEurodeltasAvailable()
  const did = useSession().currentAccount?.did
  const pds = usePdsServiceUrl()
  const client = usePdsClient()
  const queryClient = useQueryClient()

  return useMutation({
    scope: {id: `eurodeltasPet:${did}`},
    async mutationFn(change: {enabled: boolean} | {pet: PetEntry; catalogPds: string}) {
      if (!available || !did || !pds || client.assertDid !== did) {
        throw new Error('Eurodeltas is unavailable')
      }

      const current = await readRecord(pds, did, PET)
      const previous = current && petRecord.safeParse(current.value)
      let record
      if ('pet' in change) {
        const response = await fetch(sheetUrl(change.catalogPds, CATALOG_DID, change.pet))
        if (!response.ok) throw new Error('Could not download the pet artwork')
        const image = await response.blob()
        if (image.size !== change.pet.sheet.size || image.type !== 'image/png') {
          throw new Error('Invalid pet artwork')
        }
        const {blob} = await uploadBlob(client, image, 'image/png')
        if (!('ref' in blob) || blob.ref.toString() !== change.pet.sheet.ref.$link) {
          throw new Error('The pet artwork did not match the catalog')
        }
        record = petRecord.parse({
          $type: PET,
          enabled: previous?.success ? previous.data.enabled : true,
          pet: change.pet,
        })
      } else {
        if (!previous?.success) throw new Error('Pet record unavailable')
        record = {...previous.data, enabled: change.enabled}
      }

      await client.call(com.atproto.repo.putRecord, {
        repo: did,
        collection: PET,
        rkey: 'self',
        swapRecord: current?.cid ?? null,
        validate: false,
        record: {
          ...record,
          pet: {
            ...record.pet,
            sheet: {...record.pet.sheet, ref: CID.parse(record.pet.sheet.ref.$link)},
          },
        },
      })
      return record
    },
    async onSuccess(record) {
      const queryKey = ownPetKey(did, pds)
      await queryClient.cancelQueries({queryKey})
      queryClient.setQueryData(queryKey, record)
    },
    onError() {
      void queryClient.invalidateQueries({queryKey: ownPetKey(did, pds)})
    },
  })
}
