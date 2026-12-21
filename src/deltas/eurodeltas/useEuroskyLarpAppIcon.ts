import {useEffect} from 'react'
import {getAppIcon, setAppIcon} from '@bsky.app/expo-dynamic-app-icon'

import {logger} from '#/logger'
import * as persisted from '#/state/persisted'
import {device} from '#/storage'

export function useEuroskyLarpAppIcon() {
  useEffect(() => {
    function syncIcon() {
      const enabled = persisted.get('deltasPreferences')?.euroskyLarpMode
      const previous = device.get(['euroskyLarpPreviousAppIcon'])
      if (!enabled && !previous) return

      try {
        const current = getAppIcon()
        if (enabled) {
          if (
            current === 'DEFAULT' ||
            current === 'default_light' ||
            current === 'default_dark' ||
            current === 'testflight'
          ) {
            device.set(['euroskyLarpPreviousAppIcon'], current)
            setAppIcon(current === 'default_dark' ? 'mu_dark' : 'mu_light')
          }
        } else if (previous) {
          if (current === 'mu_light' || current === 'mu_dark') {
            if (!setAppIcon(previous === 'DEFAULT' ? null : previous)) return
          }
          device.remove(['euroskyLarpPreviousAppIcon'])
        }
      } catch (error) {
        logger.warn('Failed to sync Eurosky LARP app icon', {safeMessage: error})
      }
    }

    syncIcon()
    // Android may close the app when the icon changes, so wait for persistence.
    return persisted.onUpdate('deltasPreferences', syncIcon)
  }, [])
}
