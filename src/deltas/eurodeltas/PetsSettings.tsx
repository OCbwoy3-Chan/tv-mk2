import {useState} from 'react'
import {ActivityIndicator, View} from 'react-native'
import {useReducedMotion} from 'react-native-reanimated'
import {Trans, useLingui} from '@lingui/react/macro'

import {useDeltasPreferences, useSetDeltasPreference} from '#/deltas/preferences'
import {useAtmochiSpecies} from '#/features/petCompanion/atmochi/useAtmochiPet'
import {useSession} from '#/state/session'
import * as SettingsList from '#/screens/Settings/components/SettingsList'
import {RunesScreenLayout} from '#/screens/Settings/RunesSettings/components/RunesScreenLayout'
import {atoms as a, useTheme} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {Button, ButtonText} from '#/components/Button'
import * as Toggle from '#/components/forms/Toggle'
import {Heart2_Stroke2_Corner0_Rounded as HeartIcon} from '#/components/icons/Heart2'
import {InlineLinkText} from '#/components/Link'
import {Text} from '#/components/Typography'
import {CATALOG_DID, type PetEntry, petId, sheetUrl} from './petData'
import {defaultPet, PetPicker} from './PetPicker'
import {useEurodeltasAvailable, useOwnPet, usePetCatalog, useSavePet} from './petQueries'
import {PetSprite} from './PetSprite'

export function EurodeltasPetsScreen() {
  const {t: l} = useLingui()
  const t = useTheme();
  const available = useEurodeltasAvailable()
  const did = useSession().currentAccount?.did

  return (
    <RunesScreenLayout titleText={l`Companion`}>
      {available ? <PetsSettings key={did} /> : (
        <Text style={a.p_lg}>
          <Trans>Enable Eurosky mode in Deltas → App to use pets.</Trans>
        </Text>
      )}
      <View style={[a.py_lg]}>
        <Text style={[a.text_xs, a.px_3xl, t.atoms.text_contrast_low, a.text_center]}>
          <Trans>
            The tenna.party application and its developers are not affiliated with Eurosky.
          </Trans>
        </Text>
      </View>
    </RunesScreenLayout>
  )
}

function PetsSettings() {
  const {t: l} = useLingui()
  const {atmochiCompanionEnabled} = useDeltasPreferences()
  const setPreference = useSetDeltasPreference()
  const atmochi = useAtmochiSpecies()
  const catalog = usePetCatalog()
  const own = useOwnPet()
  const save = useSavePet()
  const reducedMotion = useReducedMotion()
  const [selectedId, setSelectedId] = useState<string>()
  const [failedPreview, setFailedPreview] = useState<string>()
  const pets = catalog.data?.pets ?? []
  const savedId = own.data ? petId(own.data.pet) : undefined
  const selected = pets.find(pet => petId(pet) === (selectedId ?? savedId)) ?? defaultPet(pets)
  const needsImport = selected && (
    petId(selected) !== savedId || selected.sheet.ref.$link !== own.data?.pet.sheet.ref.$link
  )
  function selectPet(pet: PetEntry) {
    setSelectedId(petId(pet))
    setFailedPreview(undefined)
    save.reset()
  }
  const previewUrl = selected && catalog.data && sheetUrl(catalog.data.pds, CATALOG_DID, selected)

  return (
    <>
      <SettingsList.Group contentContainerStyle={[a.gap_sm]}>
        <SettingsList.ItemIcon icon={HeartIcon} />
        <SettingsList.ItemText>
          <Trans>Companion</Trans>
        </SettingsList.ItemText>
        <Text>
          <Trans>A little pet keeps you company at the bottom of the screen.</Trans>
        </Text>
        <Toggle.Item
          name="eurodeltas-pet"
          label={l`Show the catalog pet`}
          value={own.data?.enabled ?? false}
          disabled={!own.data || save.isPending}
          onChange={enabled => save.mutate({enabled})}
          style={a.w_full}>
          <Toggle.LabelText style={a.flex_1}>
            <Trans>Show the catalog pet</Trans>
          </Toggle.LabelText>
          <Toggle.Platform />
        </Toggle.Item>
        {(atmochi.species || atmochiCompanionEnabled) && (
          <Toggle.Item
            name="atmochi-companion"
            label={l`Use your Atmochi pet`}
            value={atmochiCompanionEnabled}
            onChange={enabled => setPreference('atmochiCompanionEnabled', enabled)}
            style={a.w_full}>
            <Toggle.LabelText style={a.flex_1}>
              <Trans>Use your Atmochi pet</Trans>
            </Toggle.LabelText>
            <Toggle.Platform />
          </Toggle.Item>
        )}
        {atmochi.status === 'unshared' && (
          <Text>
            <Trans>Share your pet’s sprite in Atmochi to use it here.</Trans>
          </Text>
        )}
      </SettingsList.Group>
      {own.isFetching && !own.data && <ActivityIndicator />}
      {own.isError && (
        <View style={a.px_xl}>
          <Button
            label={l`Retry loading your pet`}
            onPress={() => void own.refetch()}
            color="secondary"
            size="small">
            <ButtonText><Trans>Retry loading your pet</Trans></ButtonText>
          </Button>
        </View>
      )}
      {catalog.isPending && <ActivityIndicator />}
      {(catalog.isError || catalog.data === null) && (
        <View style={[a.px_xl, a.py_md, a.gap_sm]}>
          {catalog.data === null ? (
            <Admonition type="info">
              <Trans>
                You need to{' '}
                <InlineLinkText
                  to="https://tangled.org/strings/kris.kralsei.stream/3n3u7mbin4swi"
                  label={l`Open the pet upload script`}>
                  upload the pets
                </InlineLinkText> from Eurosky's source tree before using this feature.
              </Trans>
            </Admonition>
          ) : (
            <Text><Trans>The pet catalog could not be loaded.</Trans></Text>
          )}
          <Button label={l`Retry loading the catalog`} onPress={() => void catalog.refetch()} color="secondary" size="small">
            <ButtonText><Trans>Retry</Trans></ButtonText>
          </Button>
        </View>
      )}
      {selected && catalog.data && (
        <PetPicker
          pets={pets}
          pds={catalog.data.pds}
          selected={selected}
          disabled={save.isPending}
          onSelect={selectPet}
        />
      )}
      {selected && previewUrl && needsImport && (
        <View style={[a.px_xl, a.py_md, a.gap_sm]}>
          {failedPreview === previewUrl ? (
            <Text><Trans>Couldn’t load the pet artwork.</Trans></Text>
          ) : (
            <PetSprite key={previewUrl} pet={selected} uri={previewUrl} animate={!reducedMotion} onError={() => setFailedPreview(previewUrl)} />
          )}
          <Text><Trans>Importing publishes this pet and its artwork in your public AT Protocol repository.</Trans></Text>
          <Button
            label={l`Import pet`}
            color="primary"
            size="small"
            disabled={save.isPending || failedPreview === previewUrl}
            onPress={() => {
              if (catalog.data) save.mutate({pet: selected, catalogPds: catalog.data.pds})
            }}>
            <ButtonText><Trans>Import pet</Trans></ButtonText>
          </Button>
        </View>
      )}
      {save.isPending && <ActivityIndicator />}
      {save.isError && <Text accessibilityRole="alert"><Trans>Couldn’t save your pet. Try again.</Trans></Text>}
      {save.isSuccess && <Text accessibilityLiveRegion="polite"><Trans>Pet saved.</Trans></Text>}
    </>
  )
}
