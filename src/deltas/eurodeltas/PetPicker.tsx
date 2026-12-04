import {View} from 'react-native'
import {useReducedMotion} from 'react-native-reanimated'
import {useLingui} from '@lingui/react/macro'

import * as SettingsList from '#/screens/Settings/components/SettingsList'
import {atoms as a, useTheme} from '#/alf'
import {Pressable} from '#/components/Pressable'
import {Text} from '#/components/Typography'
import {CATALOG_DID, type PetEntry, petId, sheetUrl} from './petData'
import {PetSprite} from './PetSprite'

const SWATCH_SIZE = 64
const DOG_BREEDS = new Set([
  'labrador',
  'golden-retriever',
  'husky',
  'dalmatian',
  'rottweiler',
  'cane-corso',
  'dogo-argentino',
  'pharaoh-hound',
])

function animal(pet: PetEntry) {
  return DOG_BREEDS.has(pet.species) ? 'dog' : pet.species
}

function speciesLabel(pet: PetEntry) {
  return pet.label.split(' · ')[0]
}

function colorLabel(pet: PetEntry) {
  return pet.label.split(' · ')[1] ?? pet.variant
}

function groupPets(pets: PetEntry[], group: (pet: PetEntry) => string) {
  const groups = new Map<string, PetEntry[]>()
  for (const pet of pets) {
    const key = group(pet)
    const entries = groups.get(key)
    if (entries) entries.push(pet)
    else groups.set(key, [pet])
  }
  return groups
}

export function defaultPet(pets: PetEntry[]) {
  return pets.find(pet => pet.species === 'cat' && pet.variant === 'orange') ?? pets[0]
}

export function PetPicker({
  pets,
  pds,
  selected,
  disabled,
  onSelect,
}: {
  pets: PetEntry[]
  pds: string
  selected: PetEntry
  disabled: boolean
  onSelect: (pet: PetEntry) => void
}) {
  const {t: l} = useLingui()
  const animalGroups = groupPets(pets, animal)
  const breeds = groupPets(animalGroups.get(animal(selected)) ?? [], pet => pet.species)
  const variants = breeds.get(selected.species) ?? []

  function representative(entries: PetEntry[]) {
    return entries.find(pet => petId(pet) === petId(selected)) ??
      entries.find(pet => pet.variant === selected.variant) ??
      entries.find(pet =>
        (pet.species === 'cat' && pet.variant === 'orange') ||
        (pet.species === 'labrador' && pet.variant === 'ruby'),
      ) ??
      entries[0]
  }

  return (
    <>
      {animalGroups.size > 1 && (
        <PickerRow
          title={l`Animal`}
          hint={l`Selects this animal`}
          options={Array.from(animalGroups, ([key, entries]) => ({
            pet: representative(entries),
            label: key === 'dog' ? l`Dog` : speciesLabel(entries[0]),
            selected: key === animal(selected),
          }))}
          pds={pds}
          disabled={disabled}
          onSelect={onSelect}
        />
      )}
      {breeds.size > 1 && (
        <PickerRow
          title={l`Breed`}
          hint={l`Selects this breed`}
          options={Array.from(breeds, ([key, entries]) => ({
            pet: representative(entries),
            label: speciesLabel(entries[0]),
            selected: key === selected.species,
          }))}
          pds={pds}
          disabled={disabled}
          onSelect={onSelect}
        />
      )}
      {variants.length > 1 && (
        <PickerRow
          title={l`Color`}
          hint={l`Selects this color`}
          options={variants.map(pet => ({
            pet,
            label: colorLabel(pet),
            selected: petId(pet) === petId(selected),
          }))}
          pds={pds}
          disabled={disabled}
          onSelect={onSelect}
        />
      )}
    </>
  )
}

function PickerRow({
  title,
  hint,
  options,
  pds,
  disabled,
  onSelect,
}: {
  title: string
  hint: string
  options: {pet: PetEntry; label: string; selected: boolean}[]
  pds: string
  disabled: boolean
  onSelect: (pet: PetEntry) => void
}) {
  const t = useTheme()
  const reducedMotion = useReducedMotion()
  return (
    <>
      <SettingsList.Divider />
      <View style={[a.px_xl, a.py_md, a.gap_md]}>
        <Text style={[a.text_md, a.font_bold]}>{title}</Text>
        <View style={[a.flex_row, a.flex_wrap, a.gap_md]}>
          {options.map(({pet, label, selected}) => (
            <Pressable
              key={petId(pet)}
              accessibilityRole="button"
              accessibilityState={{selected, disabled}}
              accessibilityLabel={label}
              accessibilityHint={hint}
              disabled={disabled}
              onPress={() => onSelect(pet)}
              style={[a.align_center, a.gap_xs, {width: SWATCH_SIZE + 12}]}>
              {({focused, hovered, pressed}) => (
                <>
                  <View
                    style={[
                      a.align_center,
                      a.justify_end,
                      a.rounded_md,
                      a.border,
                      t.atoms.border_contrast_low,
                      t.atoms.bg_contrast_25,
                      {width: SWATCH_SIZE + 12, height: SWATCH_SIZE + 12, paddingBottom: 2},
                      (hovered || pressed) && t.atoms.bg_contrast_50,
                      selected && {
                        borderColor: t.palette.primary_500,
                        borderWidth: 2,
                        backgroundColor: t.palette.primary_25,
                      },
                      focused && {borderWidth: 2, borderColor: t.palette.primary_500},
                    ]}>
                    <PetSprite
                      pet={pet}
                      uri={sheetUrl(pds, CATALOG_DID, pet)}
                      size={SWATCH_SIZE}
                      animate={selected && !reducedMotion}
                    />
                  </View>
                  <Text
                    emoji
                    style={[
                      a.text_xs,
                      a.text_center,
                      selected ? {color: t.palette.primary_500} : t.atoms.text_contrast_medium,
                    ]}>
                    {label}
                  </Text>
                </>
              )}
            </Pressable>
          ))}
        </View>
      </View>
    </>
  )
}
