import {type HostInstance} from 'react-native'

import {IS_WEB} from '#/env'

export type ViewRect = {
  x: number
  y: number
  width: number
  height: number
}

export function measureViewRect(
  view: HostInstance | null,
  cb: (rect: ViewRect | null) => void,
) {
  const target = view
  if (!target) {
    cb(null)
    return
  }

  /*
   * On web, read the rect right away: measureInWindow defers each read to its
   * own timer, which adds up when measuring many views while scrolling
   */
  if (IS_WEB && typeof target.getBoundingClientRect === 'function') {
    const rect = target.getBoundingClientRect()
    cb({x: rect.left, y: rect.top, width: rect.width, height: rect.height})
    return
  }

  if (typeof target.measureInWindow === 'function') {
    target.measureInWindow(
      (x: number, y: number, width: number, height: number) => {
        cb({x, y, width, height})
      },
    )
    return
  }

  if (typeof target.getBoundingClientRect === 'function') {
    const rect = target.getBoundingClientRect()
    cb({
      x: rect.left,
      y: rect.top,
      width: rect.width,
      height: rect.height,
    })
    return
  }

  if (typeof target.measure === 'function') {
    target.measure(
      (
        _x: number,
        _y: number,
        width: number,
        height: number,
        pageX: number,
        pageY: number,
      ) => {
        cb({x: pageX, y: pageY, width, height})
      },
    )
    return
  }

  cb(null)
}
