import {useKawaiiMode} from '#/state/preferences/kawaii'
import {useDeltasPreferences} from '#/deltas/preferences'

export type LogoVariant = 'default' | 'kawaii' | 'mu'

export function useLogoVariant(allowVariants = true): LogoVariant {
  const kawaii = useKawaiiMode()
  const {euroskyLarpMode} = useDeltasPreferences()

  if (euroskyLarpMode) return 'mu'
  if (!allowVariants) return 'default'
  if (kawaii) return 'kawaii'
  return 'default'
}
