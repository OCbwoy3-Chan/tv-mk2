import { Trans, useLingui } from '@lingui/react/macro'

import { DeltasSettingItem } from '#/screens/Settings/Deltas/components/DeltasSettingItem'
import { ImportNotificationSettings } from '#/screens/Settings/Deltas/components/ImportNotificationSettings'
import { type DeltasSetting } from '#/screens/Settings/Deltas/components/types'
import { RunesScreenLayout } from '#/screens/Settings/RunesSettings/components/RunesScreenLayout'
import { BellRinging_Stroke2_Corner0_Rounded as BellIcon } from '#/components/icons/Bell'
import { Hashtag_Stroke2_Corner0_Rounded as HashtagIcon } from '#/components/icons/Hashtag'
import { Message_Stroke2_Corner0_Rounded as MessageIcon } from '#/components/icons/Message'
import { Window_Stroke2_Corner2_Rounded as WindowIcon } from '#/components/icons/Window'
import { InlineLinkText } from '#/components/Link'
import { MuffinIcon } from '#/components/icons/Muffin'
import { TILES_AVAILABLE } from '#/features/tiles/availability'
import { Camera_Stroke2_Corner0_Rounded as CameraIcon } from '#/components/icons/Camera'
import { ToneIndicator } from '#/deltas/feat/ToneIndicator'

export function DeltasAppQuirksSettingsScreen() {
  const { t: l } = useLingui()
  const settings: DeltasSetting[] = [
    {
      type: 'toggle',
      label: l`Show tone indicators`,
      value: 'showToneIndicators',
      icon: MessageIcon,
      info: (
        <Trans>
          Show tooltips for tone indicators like{' '}
          <ToneIndicator indicator="srs" text="/srs" /> in posts.
        </Trans>
      ),
    },
    {
      type: 'toggle',
      label: l`Even more customizable post TIDs`,
      value: 'evenMoreCustomizablePostTids',
      info: (
        <Trans>
          Offends ATProto by letting you make posts with TIDs like{' '}
          <InlineLinkText
            to="/profile/did:web:vessel.darkworld.download/post/deltarunetmrw"
            label={l`Post by Kris with the deltarunetmrw TID`}>
            deltarunetmrw
          </InlineLinkText>.
          Customizable in the composer.
        </Trans>
      ),
      icon: HashtagIcon,
    },
    {
      type: 'toggle',
      label: l`Notifications V2 workaround`,
      value: 'euroskyNotifWorkaround',
      info: l`Some AppViews might not have implemented Notifications V2.`,
      icon: BellIcon,
    },
    {
      type: 'toggle',
      label: l`Muffin`,
      value: 'muffin',
      icon: MuffinIcon,
      info: (
        <Trans>
          muffin button.{' '}
          <InlineLinkText
            to="/profile/did:plc:sgi76z3gpjpxcdg6ohrmaahz/post/3n3u7y4dvhk2j"
            label={l`a post asking this to be added`}>
            hell yeah
          </InlineLinkText>.
        </Trans>
      )
    },
    {
      type: 'toggle',
      label: l`Origo mode`,
      value: 'origoMode',
      info: l`Spoof EXIF metadata to be taken in the Origo tunnels. Might not work. Dangerous.`,
      icon: CameraIcon,
    },
  ]

  if (TILES_AVAILABLE) {
    settings.push({
      type: 'toggle',
      label: l`Show "Add app" button`,
      value: 'showAddDazzleButton',
      info: l`Add mini-apps to your posts. Won't work on mu unless you're verified on there.`,
      icon: WindowIcon,
    })
  }

  return (
    <RunesScreenLayout titleText={l`App`}>
      {settings.map(setting => (
        <DeltasSettingItem key={setting.value} setting={setting} />
      ))}
      <ImportNotificationSettings />
    </RunesScreenLayout>
  )
}
