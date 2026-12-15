import {useEffect, useRef, useState} from 'react'
import {Pressable, useWindowDimensions} from 'react-native'
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import {useLingui} from '@lingui/react/macro'

import {useAtmochiSpecies} from '#/features/petCompanion/atmochi/useAtmochiPet'
import {useDeltasPreferences} from '#/deltas/preferences'
import {useHaptics} from '#/lib/haptics'
import {usePdsServiceUrl, useSession} from '#/state/session'
import {useShellLayout} from '#/state/shell/shell-layout'
import {IS_WEB} from '#/env'
import {petId, sheetUrl} from './petData'
import {useEurodeltasAvailable, useOwnPet} from './petQueries'
import {type DrawablePet, PetSprite} from './PetSprite'

export function PetCompanion() {
  const available = useEurodeltasAvailable()
  const {currentAccount} = useSession()
  const pds = usePdsServiceUrl()
  const {data} = useOwnPet()
  const {atmochiCompanionEnabled} = useDeltasPreferences()
  const wantsAtmochi = available && atmochiCompanionEnabled
  const atmochi = useAtmochiSpecies({enabled: wantsAtmochi})
  const species = atmochi.species
  const sheet = species?.sheets.default

  if (wantsAtmochi && atmochi.status === 'pending') return null
  if (wantsAtmochi && species && typeof sheet === 'object' && sheet.uri) {
    return (
      <WanderingPet
        key={sheet.uri}
        uri={sheet.uri}
        pet={{
          ...species,
          species: species.id,
          variant: species.defaultVariant,
          clips: Object.entries(species.clips).map(([name, clip]) => ({
            name,
            ...clip,
          })),
        }}
      />
    )
  }

  if (!available || !currentAccount || !pds || !data?.enabled) return null

  const {pet} = data
  return (
    <WanderingPet
      key={`${currentAccount.did}:${petId(pet)}:${pet.sheet.ref.$link}`}
      pet={pet}
      uri={sheetUrl(pds, currentAccount.did, pet)}
    />
  )
}

function WanderingPet({pet, uri}: {pet: DrawablePet; uri: string}) {
  const {t: l} = useLingui()
  const {width} = useWindowDimensions()
  const {footerHeight} = useShellLayout()
  const reducedMotion = useReducedMotion()
  const haptics = useHaptics()
  const {behavior, size, frame, hitbox} = pet
  const [state, setState] = useState(behavior.idle)
  const [facing, setFacing] = useState<1 | -1>(1)
  const [failed, setFailed] = useState(false)
  const [reaction, setReaction] = useState<{state: string; token: number} | null>(null)
  const reactionToken = useRef(0)
  const x = useSharedValue(Math.max(0, (width - size) / 2))
  const position = useAnimatedStyle(() => ({
    bottom: footerHeight.get(),
    transform: [{translateX: x.get()}],
  }))

  useEffect(() => {
    if (failed) return
    const maxX = Math.max(0, width - size)
    if (reducedMotion) {
      x.set(maxX / 2)
      return
    }
    x.set(Math.max(0, Math.min(maxX, x.get())))
    let timer: ReturnType<typeof setTimeout>

    function playThen(name: string, next: () => void, hold?: number) {
      setState(name)
      const clip = pet.clips.find(item => item.name === name)
      timer = setTimeout(next, hold ?? (clip ? clip.frames * 1000 / clip.fps : 1000))
    }

    function rest() {
      const choice = pick(behavior.ambient)
      if (!choice) return
      const hold = () => playThen(choice.state, wander, between(choice.min, choice.max))
      if (choice.enter && !pet.loopStates.includes(choice.enter)) {
        playThen(choice.enter, hold)
      } else {
        hold()
      }
    }

    function wander() {
      if (Math.random() >= 0.45 || maxX === 0) {
        rest()
        return
      }
      const target = between(0, maxX)
      const from = x.get()
      const duration = Math.max(700, Math.abs(target - from) / behavior.walkSpeed * 1000)
      const goingRight = target > from
      const facesRight = goingRight === (behavior.walkFacesRight !== false)
      setFacing(behavior.walkLeft || facesRight ? 1 : -1)
      x.set(withTiming(target, {duration, easing: Easing.linear}))
      const walk = (!goingRight && behavior.walkLeft) || behavior.walk
      playThen(walk, rest, duration)
    }

    if (reaction) {
      playThen(reaction.state, () => setReaction(null), pet.loopStates.includes(reaction.state) ? 2600 : undefined)
    } else {
      playThen(behavior.idle, wander, 800)
    }

    return () => {
      clearTimeout(timer)
      cancelAnimation(x)
    }
  }, [behavior, failed, pet, reaction, reducedMotion, size, width, x])

  if (failed) return null
  const pose = reducedMotion ? behavior.idle : state
  const spriteFacing =
    pet.species !== 'kris' || pose === behavior.walk || pose === behavior.idle
      ? facing
      : 1
  const scale = size / frame
  const hitArea = hitbox
    ? {
        left: (spriteFacing === 1 ? hitbox.x : frame - hitbox.x - hitbox.w) * scale,
        top: hitbox.y * scale,
        width: hitbox.w * scale,
        height: hitbox.h * scale,
      }
    : {left: 0, top: 0, width: size, height: size}

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        {position: IS_WEB ? ('fixed' as 'absolute') : 'absolute', left: 0, width: size, height: size},
        position,
      ]}>
      <PetSprite
        key={reaction?.token ?? 'ambient'}
        pet={pet}
        uri={uri}
        state={pose}
        facing={spriteFacing}
        animate={!reducedMotion}
        onError={() => setFailed(true)}
      />
      {!reducedMotion && behavior.reactions.length > 0 && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={l`Pet your companion`}
          accessibilityHint={l`Plays a reaction`}
          onPress={() => {
            const next = pick(behavior.reactions)
            if (next) {
              haptics.tap()
              setReaction({state: next, token: ++reactionToken.current})
            }
          }}
          style={{position: 'absolute', ...hitArea}}
        />
      )}
    </Animated.View>
  )
}

function pick<T>(choices: readonly T[]): T | undefined {
  return choices[Math.floor(Math.random() * choices.length)]
}

function between(min: number, max: number) {
  return min + Math.random() * (max - min)
}
