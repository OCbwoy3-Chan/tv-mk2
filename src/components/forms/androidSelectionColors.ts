import {utils} from '#/alf'
import {IS_ANDROID} from '#/env'

/** Match TextField's selection colors in plain Android text inputs. */
export function androidSelectionColors(accent: string) {
  if (!IS_ANDROID) return undefined
  return {
    selectionColor: utils.alpha(accent, 0.4),
    cursorColor: accent,
    selectionHandleColor: accent,
  }
}
