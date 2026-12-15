import {useEffect, useState} from 'react'
import {View} from 'react-native'

import {type PetClip} from '#/features/petCompanion/types'
import {type PetEntry} from './petData'
import {PetSpriteImage} from './PetSpriteImage'

const krisReactionOffsets: Record<string, readonly number[]> = {
  Act: [13, 13, 13, 13, 13, 13, 13, 13, 13, 14, 19, 20],
  Guard: [5, 5, 5, 5, 5, 5],
  Peace: [1],
}

export type DrawablePet = Omit<PetEntry, 'sheet' | 'label' | 'clips' | 'loopStates' | 'behavior'> & {
  clips: (PetClip & {name: string})[]
  loopStates: readonly string[]
  behavior: PetEntry['behavior'] & {walkLeft?: string}
}

export function PetSprite({
  pet,
  uri,
  state = pet.behavior.idle,
  size = pet.size,
  facing = 1,
  animate,
  onError,
}: {
  pet: DrawablePet
  uri: string
  state?: string
  size?: number
  facing?: 1 | -1
  animate: boolean
  onError?: () => void
}) {
  const clip = pet.clips.find(item => item.name === state) ?? pet.clips[0]
  return (
    <Frames
      key={clip.name}
      pet={pet}
      uri={uri}
      clip={clip}
      size={size}
      facing={facing}
      animate={animate}
      onError={onError}
    />
  )
}

function Frames({
  pet,
  uri,
  clip,
  size,
  facing,
  animate,
  onError,
}: {
  pet: DrawablePet
  uri: string
  clip: DrawablePet['clips'][number]
  size: number
  facing: 1 | -1
  animate: boolean
  onError?: () => void
}) {
  const [offset, setOffset] = useState(0)
  const {fps, frames} = clip
  const loop = pet.loopStates.includes(clip.name)
  useEffect(() => {
    if (!animate || frames < 2) return
    const start = Date.now()
    const timer = setInterval(() => {
      const elapsedFrames = Math.floor((Date.now() - start) * fps / 1000)
      setOffset(loop ? elapsedFrames % frames : Math.min(frames - 1, elapsedFrames))
      if (!loop && elapsedFrames >= frames - 1) clearInterval(timer)
    }, 1000 / fps)
    return () => clearInterval(timer)
  }, [animate, fps, frames, loop])

  const {cols, rows, frame} = pet
  const frameOffset = animate ? offset : 0
  const cell = clip.row * cols + (clip.col ?? 0) + (clip.order?.[frameOffset] ?? frameOffset)
  const horizontalOffset =
    pet.species === 'kris' && pet.variant === 'dark-world'
      ? (krisReactionOffsets[clip.name]?.[frameOffset] ?? 0) * (size / frame)
      : 0
  return (
    <View pointerEvents="none" style={{width: size, height: size}}>
      <View
        style={{
          left: horizontalOffset,
          width: size,
          height: size,
          overflow: 'hidden',
          transform: [{translateY: ((clip.pad - (clip.lift?.[frameOffset] ?? 0)) * size) / frame}, {scaleX: facing}],
        }}>
        <PetSpriteImage
          uri={uri}
          onError={onError}
          style={{
            position: 'absolute',
            width: size * cols,
            height: size * rows,
            left: -(cell % cols) * size,
            top: -Math.floor(cell / cols) * size,
          }}
        />
      </View>
    </View>
  )
}
