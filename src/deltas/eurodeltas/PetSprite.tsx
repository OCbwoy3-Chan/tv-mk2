import {useEffect, useState} from 'react'
import {Image, View} from 'react-native'

import {web} from '#/alf'
import {type PetEntry} from './petData'

export function PetSprite({
  pet,
  uri,
  state = pet.behavior.idle,
  size = pet.size,
  facing = 1,
  animate,
  onError,
}: {
  pet: PetEntry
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
  pet: PetEntry
  uri: string
  clip: PetEntry['clips'][number]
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
  const cell = clip.row * cols + (clip.col ?? 0) + (animate ? offset : 0)
  return (
    <View
      pointerEvents="none"
      style={{width: size, height: size, overflow: 'hidden'}}>
      <View
        style={{
          width: size,
          height: size,
          overflow: 'hidden',
          transform: [{translateY: (clip.pad * size) / frame}, {scaleX: facing}],
        }}>
        <Image
          accessible={false}
          accessibilityIgnoresInvertColors
          onError={onError}
          source={{uri}}
          resizeMode="stretch"
          style={[
            {
              position: 'absolute',
              width: size * cols,
              height: size * rows,
              left: -(cell % cols) * size,
              top: -Math.floor(cell / cols) * size,
            },
            web({imageRendering: 'pixelated'}),
          ]}
        />
      </View>
    </View>
  )
}
