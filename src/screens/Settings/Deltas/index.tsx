import {useRef} from 'react'
import {Alert, View} from 'react-native'
import {Image} from 'expo-image'
import {useVideoPlayer} from 'expo-video'
import {Trans, useLingui} from '@lingui/react/macro'
import {type NativeStackScreenProps} from '@react-navigation/native-stack'

import {useNavigationDeduped} from '#/lib/hooks/useNavigationDeduped'
import {useSession} from '#/state/session'
import * as SettingsList from '#/screens/Settings/components/SettingsList'
import {RunesScreenLayout} from '#/screens/Settings/RunesSettings/components/RunesScreenLayout'
import {atoms as a, useBreakpoints, useTheme} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {Divider} from '#/components/Divider'
import {Globe_Stroke2_Corner0_Rounded as GlobeIcon} from '#/components/icons/Globe'
import {Hashtag_Stroke2_Corner0_Rounded as HashtagIcon} from '#/components/icons/Hashtag'
import {Lab_Stroke2_Corner0_Rounded as BeakerIcon} from '#/components/icons/Lab'
import {PaintRoller_Stroke2_Corner2_Rounded as PaintRollerIcon} from '#/components/icons/PaintRoller'
import {EuroskyIcon} from '#/components/icons/services/Eurosky'
import {ShieldCheck_Stroke2_Corner0_Rounded as ShieldCheckIcon} from '#/components/icons/Shield'
import {Star_Stroke2_Corner0_Rounded as StarIcon} from '#/components/icons/Star'
import {UserCircle_Stroke2_Corner0_Rounded as UserCircleIcon} from '#/components/icons/UserCircle'
import {createStaticClick, InlineLinkText, Link} from '#/components/Link'
import {Pressable} from '#/components/Pressable'
import {Text} from '#/components/Typography'
import {type DeltasNavigatorParams} from '#/deltas/DeltasNavigation'
import {useEurodeltasAvailable} from '#/deltas/eurodeltas/petQueries'
import {useVipStatusQuery} from '#/deltas/lib/vipEntitlement'
import {IS_WEB} from '#/env'
import {DeltasSubItem} from './components/SettingsSubItem'

type Props = NativeStackScreenProps<DeltasNavigatorParams>

export function DeltasSettingsScreen({ }: Props) {
    const { t: l } = useLingui()
    const t = useTheme();
    const { gtMobile } = useBreakpoints();
    const navigation = useNavigationDeduped();

    const showEurodeltas = useEurodeltasAvailable();
    const user = useSession();
    const { data: hasVip, isLoading } = useVipStatusQuery(user.currentAccount?.did);
    const krisTapCount = useRef(0)
    const jinglePlayer = useVideoPlayer(
        IS_WEB ? null : require('#/../assets/weird-route-jingle.mp3'),
    )

    const playJingle = () => {
        jinglePlayer.replay()
    }

    const onKrisPress = () => {
        krisTapCount.current += 1
        if (krisTapCount.current === 5) {
            krisTapCount.current = 0
            Alert.alert(l`Noelle`, l`Haha... it's... colder than I thought.`, [
                {text: l`Proceed`, onPress: playJingle},
                {text: l`Proceed`, onPress: playJingle},
            ])
        }
    }

    return (
        <RunesScreenLayout titleText="Deltas">
            <SettingsList.Item>
                <Admonition type="info" style={[a.flex_1]}>
                    The development is still work-in-progress.
                    Private posts have been dropped in preperation for{" "}
                    <InlineLinkText
                        {...createStaticClick(() =>
                            navigation.navigate("PostThread", {
                                name: "did:plc:gsbue2dtbtqzw5du5btlh7p2",
                                rkey: "3mnxh6mmlxk2k"
                            }),
                        )}
                        label={l`Bluesky Communities`}
                    >
                        Bluesky Communities
                    </InlineLinkText>.
                </Admonition>
            </SettingsList.Item>

            <View style={[a.pt_lg, a.px_lg, gtMobile && a.px_2xl]}>
                <Text
                    style={[
                        a.text_md,
                        a.font_semi_bold,
                        a.pb_md,
                        t.atoms.text_contrast_high,
                    ]}>
                    <Trans>Profile customization</Trans>
                </Text>

                <View
                    style={[
                        a.w_full,
                        a.rounded_md,
                        a.overflow_hidden,
                        t.atoms.bg_contrast_25,
                    ]}>

                    <Link
                        label={l`View or edit your profile badge`}
                        to="/settings/deltas/badge"
                    >
                        {state => (
                            <DeltasSubItem
                                title={l`Badge settings`}
                                icon={UserCircleIcon}
                                style={[
                                    (state.hovered || state.pressed) && [t.atoms.bg_contrast_50],
                                ]}
                            />
                        )}
                    </Link>

                    <Divider />

                    <Link
                        label={l`View or edit your profile decorations`}
                        to="/settings/deltas/decorations"
                    >
                        {state => (
                            <DeltasSubItem
                                title={l`Profile Decorations`}
                                icon={PaintRollerIcon}
                                style={[
                                    (state.hovered || state.pressed) && [t.atoms.bg_contrast_50],
                                ]}
                            />
                        )}
                    </Link>
                </View>
            </View>

            <View style={[a.pt_lg, a.px_lg, gtMobile && a.px_2xl]}>
                <Text
                    style={[
                        a.text_md,
                        a.font_semi_bold,
                        a.pb_md,
                        t.atoms.text_contrast_high,
                    ]}>
                    <Trans>Quirks</Trans>
                </Text>

                <View
                    style={[
                        a.w_full,
                        a.rounded_md,
                        a.overflow_hidden,
                        t.atoms.bg_contrast_25,
                    ]}>

                    <Link
                        label={l`Moderation settings`}
                        to="/settings/deltas/moderation"
                    >
                        {state => (
                            <DeltasSubItem
                                title={l`Moderation`}
                                icon={ShieldCheckIcon}
                                style={[
                                    (state.hovered || state.pressed) && [t.atoms.bg_contrast_50],
                                ]}
                            />
                        )}
                    </Link>

                    <Divider />

                    <Link
                        label={l`App quirks settings`}
                        to="/settings/deltas/app"
                    >
                        {state => (
                            <DeltasSubItem
                                title={l`App`}
                                icon={HashtagIcon}
                                style={[
                                    (state.hovered || state.pressed) && [t.atoms.bg_contrast_50],
                                ]}
                            />
                        )}
                    </Link>

                    <Divider />

                    <Link
                        label={l`Atmosphere`}
                        to="/settings/deltas/atmosphere"
                    >
                        {state => (
                            <DeltasSubItem
                                title={l`Atmosphere`}
                                icon={GlobeIcon}
                                style={[
                                    (state.hovered || state.pressed) && [t.atoms.bg_contrast_50],
                                ]}
                            />
                        )}
                    </Link>

                    <Divider />

                    <Link
                        label={l`Settings updater`}
                        to="/settings/deltas/updater"
                    >
                        {state => (
                            <DeltasSubItem
                                title={l`Settings updater`}
                                icon={BeakerIcon}
                                style={[
                                    (state.hovered || state.pressed) && [t.atoms.bg_contrast_50],
                                ]}
                            />
                        )}
                    </Link>

                    {(!isLoading && hasVip) && <>
                        <Divider />

                        <Link
                            label={l`Deltas+ settings`}
                            to="/settings/deltas/plus"
                        >
                            {state => (
                                <DeltasSubItem
                                    title={l`Deltas+`}
                                    icon={StarIcon}
                                    style={[
                                        (state.hovered || state.pressed) && [t.atoms.bg_contrast_50],
                                    ]}
                                />
                            )}
                        </Link>
                    </>}
                </View>
            </View>
            <View style={[a.pt_lg, a.px_lg, gtMobile && a.px_2xl]}>
                <Text style={[a.text_md, a.font_semi_bold, a.pb_md, t.atoms.text_contrast_high]}>
                    <Trans>Eurodeltas</Trans>
                </Text>
                <View style={[a.rounded_md, a.overflow_hidden, t.atoms.bg_contrast_25]}>
                    <Link to="/settings/deltas/eurodeltas/eurosky" label={l`Eurosky`}>
                        {state => (
                            <DeltasSubItem
                                title={l`Eurosky`}
                                icon={EuroskyIcon}
                                style={[(state.hovered || state.pressed) && t.atoms.bg_contrast_50]}
                            />
                        )}
                    </Link>
                    {showEurodeltas && (
                        <>
                            <Divider />
                            <Link to="/settings/deltas/eurodeltas/pets" label={l`Companion`}>
                                {state => (
                                    <DeltasSubItem
                                        title={l`Companion`}
                                        icon={EuroskyIcon}
                                        style={[(state.hovered || state.pressed) && t.atoms.bg_contrast_50]}
                                    />
                                )}
                            </Link>
                        </>
                    )}
                </View>
            </View>
            <View style={[a.pt_lg]}>
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={l`Kris`}
                    accessibilityHint={l`Opens an alert after five taps`}
                    disabled={IS_WEB}
                    testID="deltasKris"
                    onPress={onKrisPress}
                    style={[a.self_center, a.mt_md]}>
                    <Image
                        source={require('#/../assets/kris_overworld_splat.png')}
                        accessible={false}
                        accessibilityIgnoresInvertColors
                        resizeMode="contain"
                        style={{width: 70, height: 60}}
                    />
                </Pressable>
                <Text style={[a.text_xs, a.pt_lg, a.px_3xl, t.atoms.text_contrast_low, a.text_center]}>
                    every day i wake up to some bullshit on atproto
                </Text>
            </View>
        </RunesScreenLayout>
    )
}
