// @ts-check
const pkg = require('./package.json')
const {getNativeQueries} = require('./src/components/ShareDialog/catalog.ts')

/*
 * Tiles play on iOS in a WebView on a hosted page (see
 * src/features/tiles/README.md). WKWebView only gives service workers, which
 * the tile runtime needs, to app-bound domains, so the page's domain and the
 * loading server's go in WKAppBoundDomains (subdomains included; ten at most).
 */
const TILES_HOST_URL = String(
  process.env.EXPO_PUBLIC_TILES_HOST_URL ||
    'https://mu.webtil.es/.well-known/web-tiles/host/',
)
const TILES_HOST_DOMAIN = new URL(TILES_HOST_URL).hostname
const TILES_LOAD_DOMAIN = String(
  process.env.EXPO_PUBLIC_TILES_LOAD_DOMAIN || `load.${TILES_HOST_DOMAIN}`,
)
const TILES_APP_BOUND_DOMAINS = Array.from(
  new Set([
    TILES_HOST_DOMAIN,
    TILES_LOAD_DOMAIN.replace(/^https?:\/\//, '')
      .replace(/:\d+$/, '')
      .replace(/^load\./, ''),
  ]),
)

/**
 * @param {import('@expo/config-types').ExpoConfig} _config
 * @returns {{ expo: import('@expo/config-types').ExpoConfig }}
 */
module.exports = function (_config) {
  /**
   * App version number. Should be incremented as part of a release cycle.
   */
  const VERSION = pkg.version

  /**
   * Uses built-in Expo env vars
   *
   * @see https://docs.expo.dev/build-reference/variables/#built-in-environment-variables
   */
  const PLATFORM = process.env.EAS_BUILD_PLATFORM ?? 'web'

  const IS_TESTFLIGHT = process.env.EXPO_PUBLIC_ENV === 'testflight'
  const IS_PRODUCTION = process.env.EXPO_PUBLIC_ENV === 'production'
  const IS_E2E = process.env.EXPO_PUBLIC_ENV === 'e2e'
  const IS_DEV = !IS_TESTFLIGHT && !IS_PRODUCTION

  const ASSOCIATED_DOMAINS = [
    'applinks:witchsky.app',
    'applinks:deer.social',
    'applinks:bsky.app',
    'applinks:mu.social',
    'applinks:blacksky.community',
    'applinks:northsky.app',
    'applinks:tenna.party',
    'applinks:cope.works',
    // When testing local services, enter an ngrok (et al) domain here. It must use a standard HTTP/HTTPS port.
    ...(IS_DEV || IS_TESTFLIGHT ? [] : []),
  ]

  /*
   * EXPO_PUBLIC_ENV is also an EAS environment secret, which wins over a build
   * profile's env, so profiles opt out of OTA updates with their own flag. A
   * dev client with updates on rejects unsigned manifests from a local Metro.
   */
  const UPDATES_ENABLED =
    (IS_TESTFLIGHT || IS_PRODUCTION) && !process.env.DISABLE_UPDATES

  const USE_SENTRY = Boolean(process.env.EXPO_PUBLIC_SENTRY_DSN)
  const IOS_BUILD_NUMBER = process.env.BSKY_IOS_BUILD_NUMBER || '1'
  const ANDROID_VERSION_CODE = Number.parseInt(
    process.env.BSKY_ANDROID_VERSION_CODE || '1',
    10,
  )

  /**
   * Apps the share sheet can detect, generated from the share platform
   * catalog. Changing these needs a native build.
   */
  const SHARE_PLATFORM_QUERIES = getNativeQueries()

  const IOS_ICON_FILE =
    PLATFORM === 'web' // web build doesn't like .icon files
      ? './assets/app-icons/tenna/ios_icon_legacy_light.png'
      : IS_TESTFLIGHT
        ? './assets/app-icons/tenna/ios_icon_testflight.icon'
        : './assets/app-icons/tenna/ios_icon_default.icon'

  return {
    expo: {
      version: VERSION,
      name: 'tenna.party',
      slug: 'tennaparty',
      scheme: [
        'bluesky',
        'witchsky',
        'app.witchsky',
        'tenna',
        'app.tennaparty',
        'party.tenna',
      ],
      // owner: 'blueskysocial',
      // owner: 'neema.brown',
      runtimeVersion: {
        policy: 'appVersion',
      },
      icon: './assets/app-icons/tenna/ios_icon_legacy_light.png',
      userInterfaceStyle: 'automatic',
      primaryColor: '#ED5345',
      ios: {
        supportsTablet: true,
        bundleIdentifier: process.env.WITCHSKY_BUNDLE_ID || 'party.tenna',
        appleTeamId: process.env.WITCHSKY_APPLE_TEAM_ID || 'B3LX46C5HS',
        buildNumber: IOS_BUILD_NUMBER,
        config: {
          usesNonExemptEncryption: false,
        },
        icon: IOS_ICON_FILE,
        infoPlist: {
          UISupportedInterfaceOrientations: ['UIInterfaceOrientationPortrait'],
          'UISupportedInterfaceOrientations~ipad': [
            'UIInterfaceOrientationPortrait',
            'UIInterfaceOrientationPortraitUpsideDown',
            'UIInterfaceOrientationLandscapeLeft',
            'UIInterfaceOrientationLandscapeRight',
          ],
          WKAppBoundDomains: TILES_APP_BOUND_DOMAINS,
          CADisableMinimumFrameDurationOnPhone: true,
          UIBackgroundModes: ['remote-notification'],
          NSUserActivityTypes: ['INSendMessageIntent'],
          LSApplicationQueriesSchemes: [
            ...SHARE_PLATFORM_QUERIES.iosSchemes,
            // Sharing a post to Instagram Stories
            'instagram-stories',
          ],
          NSCameraUsageDescription:
            'Used for profile pictures, posts, and other kinds of content.',
          NSPhotoLibraryAddUsageDescription:
            'Used to save images to your library.',
          NSPhotoLibraryUsageDescription:
            'Used for profile pictures, posts, and other kinds of content',
          CFBundleSpokenName: 'tenna.party',
          CFBundleLocalizations: [
            'en',
            'an',
            'ast',
            'ca',
            'cs',
            'cy',
            'da',
            'de',
            'el',
            'eo',
            'es',
            'eu',
            'fi',
            'fr',
            'fy',
            'ga',
            'gd',
            'gl',
            'hi',
            'hu',
            'ia',
            'id',
            'it',
            'ja',
            'km',
            'ko',
            'lv',
            'ne',
            'nl',
            'pl',
            'pt-BR',
            'pt-PT',
            'ro',
            'ru',
            'sv',
            'th',
            'tr',
            'uk',
            'vi',
            'yue',
            'zh-Hans',
            'zh-Hant',
          ],
        },
        associatedDomains: ASSOCIATED_DOMAINS,
        entitlements: {
          'com.apple.developer.kernel.increased-memory-limit': true,
          'com.apple.developer.kernel.extended-virtual-addressing': true,
          'com.apple.security.application-groups': [
            process.env.WITCHSKY_BUNDLE_ID
              ? `group.${process.env.WITCHSKY_BUNDLE_ID}`
              : 'group.party.tenna',
          ],
          'com.apple.developer.usernotifications.communication': true,
          // 'com.apple.developer.device-information.user-assigned-device-name': true,
          'com.apple.developer.declared-age-range': true,
        },
        privacyManifests: {
          NSPrivacyCollectedDataTypes: [
            {
              NSPrivacyCollectedDataType: 'NSPrivacyCollectedDataTypeCrashData',
              NSPrivacyCollectedDataTypeLinked: false,
              NSPrivacyCollectedDataTypeTracking: false,
              NSPrivacyCollectedDataTypePurposes: [
                'NSPrivacyCollectedDataTypePurposeAppFunctionality',
              ],
            },
            {
              NSPrivacyCollectedDataType:
                'NSPrivacyCollectedDataTypePerformanceData',
              NSPrivacyCollectedDataTypeLinked: false,
              NSPrivacyCollectedDataTypeTracking: false,
              NSPrivacyCollectedDataTypePurposes: [
                'NSPrivacyCollectedDataTypePurposeAppFunctionality',
              ],
            },
            {
              NSPrivacyCollectedDataType:
                'NSPrivacyCollectedDataTypeOtherDiagnosticData',
              NSPrivacyCollectedDataTypeLinked: false,
              NSPrivacyCollectedDataTypeTracking: false,
              NSPrivacyCollectedDataTypePurposes: [
                'NSPrivacyCollectedDataTypePurposeAppFunctionality',
              ],
            },
          ],
          NSPrivacyAccessedAPITypes: [
            {
              NSPrivacyAccessedAPIType:
                'NSPrivacyAccessedAPICategoryFileTimestamp',
              NSPrivacyAccessedAPITypeReasons: ['C617.1', '3B52.1', '0A2A.1'],
            },
            {
              NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryDiskSpace',
              NSPrivacyAccessedAPITypeReasons: ['E174.1', '85F4.1'],
            },
            {
              NSPrivacyAccessedAPIType:
                'NSPrivacyAccessedAPICategorySystemBootTime',
              NSPrivacyAccessedAPITypeReasons: ['35F9.1'],
            },
            {
              NSPrivacyAccessedAPIType:
                'NSPrivacyAccessedAPICategoryUserDefaults',
              NSPrivacyAccessedAPITypeReasons: ['CA92.1', '1C8F.1'],
            },
          ],
        },
      },
      android: {
        icon: './assets/app-icons/tenna/android_icon_legacy_light.png',
        adaptiveIcon: {
          foregroundImage: './assets/icon-android-foreground.png',
          monochromeImage: './assets/icon-android-monochrome.png',
          backgroundColor: '#EDBC1A',
        },
        googleServicesFile: './google-services.json',
        package: process.env.WITCHSKY_BUNDLE_ID || 'app.tennaparty',
        versionCode: Number.isFinite(ANDROID_VERSION_CODE)
          ? ANDROID_VERSION_CODE
          : 1,
        blockedPermissions: ['android.permission.ACCESS_FINE_LOCATION'],
        intentFilters: [
          {
            action: 'VIEW',
            autoVerify: true,
            data: [
              {
                scheme: 'https',
                host: 'witchsky.app',
              },
              {
                scheme: 'https',
                host: 'deer.social',
              },
              {
                scheme: 'https',
                host: 'bsky.app',
              },
              {
                scheme: 'https',
                host: 'mu.social',
              },
              {
                scheme: 'https',
                host: 'blacksky.community',
              },
              {
                scheme: 'https',
                host: 'northsky.app',
              },
              {
                scheme: 'https',
                host: 'tenna.party',
              },
              {
                scheme: 'https',
                host: 'cope.works',
              },
              ...(IS_DEV
                ? [
                    {
                      scheme: 'http',
                      host: 'localhost:19006',
                    },
                  ]
                : []),
            ],
            category: ['BROWSABLE', 'DEFAULT'],
          },
        ],
      },
      web: {
        bundler: 'metro',
        favicon: './assets/favicon.png',
      },
      // updates: {
      //   url: 'https://updates.bsky.app/manifest',
      //   enabled: UPDATES_ENABLED,
      //   fallbackToCacheTimeout: 30000,
      //   codeSigningCertificate: UPDATES_ENABLED
      //     ? './code-signing/certificate.pem'
      //     : undefined,
      //   codeSigningMetadata: UPDATES_ENABLED
      //     ? {
      //         keyid: 'main',
      //         alg: 'rsa-v1_5-sha256',
      //       }
      //     : undefined,
      //   checkAutomatically: 'NEVER',
      //   channel: UPDATES_CHANNEL,
      // },
      updates: {
        url: 'https://updates.bsky.app/manifest',
        enabled: UPDATES_ENABLED,
        fallbackToCacheTimeout: 30000,
        codeSigningCertificate: UPDATES_ENABLED
          ? './code-signing/certificate.pem'
          : undefined,
        codeSigningMetadata: UPDATES_ENABLED
          ? {
              keyid: 'main',
              alg: 'rsa-v1_5-sha256',
            }
          : undefined,
        checkAutomatically: 'NEVER',
      },
      plugins: [
        [
          'expo-dev-client',
          {
            toolsButton: false,
            ...(IS_E2E
              ? {
                  launchMode: 'most-recent',
                  skipOnboarding: true,
                  showMenuAtLaunch: false,
                  ios: {
                    defaultLaunchURL: 'http://localhost:8081',
                  },
                  android: {
                    defaultLaunchURL: 'http://10.0.2.2:8081',
                  },
                }
              : {}),
          },
        ],
        'expo-asset',
        'expo-sharing',
        'expo-video',
        [
          'expo-camera',
          {
            microphonePermission: false,
            recordAudioAndroid: false,
          },
        ],
        [
          'expo-image-picker',
          {
            microphonePermission: false,
          },
        ],
        [
          'expo-media-library',
          {
            preventAutomaticLimitedAccessAlert: true,
          },
        ],
        [
          'expo-localization',
          {
            /*
             * React Native 0.88 fixed Android RTL detection, which until then
             * always reported LTR. Opt out so Android keeps rendering LTR like
             * iOS, until RTL layouts get a proper QA pass.
             */
            supportsRTL: false,
          },
        ],
        'expo-web-browser',
        'expo-background-task',
        // edits expo-widgets' output, and mods run in reverse order
        './plugins/withTrendingWidget.js',
        [
          'expo-widgets',
          {
            bundleIdentifier: process.env.WITCHSKY_BUNDLE_ID
              ? `${process.env.WITCHSKY_BUNDLE_ID}.BlueskyWidgets`
              : 'party.tenna.BlueskyWidgets',
            groupIdentifier: process.env.WITCHSKY_BUNDLE_ID
              ? `group.${process.env.WITCHSKY_BUNDLE_ID}`
              : 'group.party.tenna',
            enableAndroid: true,
            widgets: [
              {
                name: 'TrendingTopicsWidget',
                displayName: 'TV Time',
                description: "See what everybody's talking about.",
                ios: {
                  contentMarginsDisabled: true,
                  supportedFamilies: [
                    'systemSmall',
                    'systemMedium',
                    'systemLarge',
                  ],
                  // lets the widget render before the app is first opened
                  initialLayout:
                    'src/features/trendingWidget/TrendingTopicsWidget.ios.tsx',
                },
                android: {
                  // 4x3 cells, or 250x180dp on Android 11 and lower
                  minWidth: 250,
                  minHeight: 180,
                  targetCellWidth: 4,
                  targetCellHeight: 3,
                  // lets the widget render before the app is first opened
                  initialLayout:
                    'src/features/trendingWidget/TrendingTopicsWidget.android.tsx',
                },
              },
            ],
          },
        ],
        [
          'react-native-nano-icons',
          {
            /*
             * One font per codegen directory under `assets/icons/`, see
             * `scripts/icons/README.md`.
             */
            iconSets: ['ui', 'brands', 'community'].map(lane => ({
              inputDir: `./assets/icons/${lane}`,
              outputDir: './assets/nano-icons/nanoicons',
              fontFamily: `icons-${lane}`,
            })),
            /*
             * The same SVGs as native symbols, for UI that can't render a
             * React component, e.g. `InlineMenu`. Custom SF Symbols
             * in the asset catalog on iOS, VectorDrawables on Android. Built
             * at prebuild, so the output is not committed.
             */
            symbolSets: ['ui', 'brands', 'community'].map(lane => ({
              inputDir: `./assets/icons/${lane}`,
              outputDir: './assets/nano-icons/symbols',
              name: `icons-${lane}`,
              /*
               * Size by the viewBox, padding included, like the font icons.
               * Android menus expect Material's padded 24dp box, and
               * `@expo/ui` ignores the translating `<group>` a content fit
               * needs.
               */
              fit: 'viewBox',
            })),
          },
        ],
        /*
         * Mods run in reverse registration order. Register the system bars
         * plugin before expo-navigation-bar, which removes
         * `android:windowLightNavigationBar` when no `style` is set.
         */
        './plugins/withAndroidStylesSystemBarsPlugin.js',
        ['expo-navigation-bar', {enforceContrast: false}],
        ...(USE_SENTRY
          ? [
              /** @type {[string, any]} */ ([
                '@sentry/react-native/expo',
                {
                  organization: 'blueskyweb',
                  project: 'app',
                  url: 'https://sentry.io',
                  experimental_android: {
                    enableAndroidGradlePlugin: true,
                  },
                },
              ]),
            ]
          : []),
        [
          'expo-build-properties',
          {
            ios: {
              deploymentTarget: '16.4',
              buildReactNativeFromSource: true,
              ccacheEnabled: IS_DEV,
              cxxLanguageStandard: 'c++23',
              extraPods: [
                {
                  name: 'MCEmojiPicker',
                  git: 'https://github.com/bluesky-social/MCEmojiPicker.git',
                  branch: 'main',
                },
              ],
            },
            android: {
              compileSdkVersion: 37,
              targetSdkVersion: 36,
              buildToolsVersion: '37.0.0',
              buildReactNativeFromSource: true,
              enableMinifyInReleaseBuilds: true,
            },
          },
        ],
        [
          'expo-notifications',
          {
            icon: './assets/icon-android-notification.png',
            color: '#ED5345',
            sounds: PLATFORM === 'ios' ? ['assets/dm.aiff'] : ['assets/dm.mp3'],
            // Must match FALLBACK_CHANNEL_ID in src/lib/notifications/channels.ts
            defaultChannel: 'expo_notifications_fallback_notification_channel',
          },
        ],
        './plugins/starterPackAppClipExtension/withStarterPackAppClip.js',
        './plugins/withGradleJVMHeapSizeIncrease.js',
        './plugins/withAndroidManifestLargeHeapPlugin.js',
        './plugins/withAndroidManifestFCMIconPlugin.js',
        './plugins/withAndroidManifestIntentQueriesPlugin.js',
        [
          './plugins/withAndroidManifestSharePlatformQueriesPlugin.js',
          {
            packages: SHARE_PLATFORM_QUERIES.androidPackages,
            schemes: SHARE_PLATFORM_QUERIES.androidSchemes,
          },
        ],
        './plugins/withAndroidManifestOptionalCameraPlugin.js',
        './plugins/withAndroidStylesAccentColorPlugin.js',
        './plugins/withAndroidNoJitpackPlugin.js',
        './plugins/withAndroidPreparedTextLayoutPlugin.js',
        './plugins/withAndroidComposeVersion.js',
        './plugins/withIOSWindowingControlStyle.js',
        './plugins/shareExtension/withShareExtensions.js',
        './plugins/notificationsExtension/withNotificationsExtension.js',
        [
          'expo-font',
          {
            ios: {
              /*
               * Uncompressed TTF rather than WOFF2: iOS decompresses WOFF2
               * fonts on every launch, which took ~200 ms of the startup
               * critical path. These are the same Inter 4.001 fonts as the
               * WOFF2 files used on web.
               */
              fonts: [
                './assets/fonts/inter/InterVariable.ttf',
                './assets/fonts/inter/InterVariable-Italic.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex-Regular.ttf',
              ],
            },
            android: {
              fonts: [
                './assets/fonts/inter/InterVariable.woff2',
                './assets/fonts/inter/InterVariable-Italic.woff2',
                './assets/fonts/inter/Inter-Regular.otf',
                './assets/fonts/inter/Inter-Italic.otf',
                './assets/fonts/inter/Inter-Medium.otf',
                './assets/fonts/inter/Inter-MediumItalic.otf',
                './assets/fonts/inter/Inter-SemiBold.otf',
                './assets/fonts/inter/Inter-SemiBoldItalic.otf',
                './assets/fonts/inter/Inter-Bold.otf',
                './assets/fonts/inter/Inter-BoldItalic.otf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_9pt-Thin.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_9pt-ExtraLight.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_9pt-Light.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_9pt-Regular.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_9pt-Medium.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_9pt-SemiBold.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_9pt-Bold.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_9pt-ExtraBold.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_9pt-Black.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_24pt-Thin.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_24pt-ExtraLight.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_24pt-Light.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_24pt-Regular.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_24pt-Medium.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_24pt-SemiBold.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_24pt-Bold.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_24pt-ExtraBold.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_24pt-Black.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_36pt-Thin.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_36pt-ExtraLight.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_36pt-Light.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_36pt-Regular.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_36pt-Medium.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_36pt-SemiBold.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_36pt-Bold.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_36pt-ExtraBold.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_36pt-Black.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_72pt-Thin.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_72pt-ExtraLight.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_72pt-Light.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_72pt-Regular.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_72pt-Medium.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_72pt-SemiBold.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_72pt-Bold.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_72pt-ExtraBold.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_72pt-Black.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_120pt-Thin.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_120pt-ExtraLight.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_120pt-Light.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_120pt-Regular.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_120pt-Medium.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_120pt-SemiBold.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_120pt-Bold.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_120pt-ExtraBold.ttf',
                './assets/fonts/google-sans-flex/GoogleSansFlex_120pt-Black.ttf',
              ],
            },
          },
        ],
        [
          'expo-splash-screen',
          {
            ios: {
              backgroundColor: '#fefbfb',
              image: './assets/logo.png',
              resizeMode: 'contain',
              dark: {
                backgroundColor: '#281c1c',
                image: './assets/logo.png',
                resizeMode: 'contain',
              },
            },
            android: {
              backgroundColor: '#fefbfb',
              image: './assets/logo.png',
              imageWidth: 102, // even division of 306px
              dark: {
                backgroundColor: '#281c1c',
                image: './assets/logo.png',
                imageWidth: 102,
              },
            },
          },
        ],
        [
          '@bsky.app/expo-dynamic-app-icon',
          {
            /**
             * Default set
             */
            default_light: {
              ios: './assets/app-icons/tenna/ios_icon_legacy_light.png',
              android: './assets/app-icons/tenna/android_icon_legacy_light.png',
              prerendered: true,
            },
            default_dark: {
              ios: './assets/app-icons/tenna/ios_icon_legacy_dark.png',
              android: './assets/app-icons/tenna/android_icon_legacy_dark.png',
              prerendered: true,
            },

            mu_light: {
              ios: './assets/app-icons/mu/ios_icon_legacy_light.png',
              android: './assets/app-icons/mu/android_icon_legacy_light.png',
              prerendered: true,
            },
            mu_dark: {
              ios: './assets/app-icons/mu/ios_icon_legacy_dark.png',
              android: './assets/app-icons/mu/android_icon_legacy_dark.png',
              prerendered: true,
            },
            liquid_glass_r: {
              ios: './assets/app-icons/roblox/ios_icon_roblox_classic.png',
              android:
                './assets/app-icons/roblox/android_icon_roblox_classic.png',
              prerendered: true,
            },
            liquid_glass_o: {
              ios: './assets/app-icons/roblox/ios_icon_roblox.png',
              android: './assets/app-icons/roblox/android_icon_roblox.png',
              prerendered: true,
            },
            roblox_hollow: {
              ios: './assets/app-icons/roblox/ios_icon_roblox_hollow.png',
              android:
                './assets/app-icons/roblox/android_icon_roblox_hollow.png',
              prerendered: true,
            },
            liquid_glass_bluesky: {
              ios: './assets/app-icons/bsky/ios_icon_bluesky_liquid_glass.png',
              android:
                './assets/app-icons/bsky/android_icon_bluesky_legacy_light.png',
              prerendered: true,
            },
            testflight: {
              ios: './assets/app-icons/tenna/ios_icon_testflight.png',
              android: './assets/app-icons/tenna/android_icon_testflight.png',
              prerendered: true,
            },
            bluesky_dark: {
              ios: './assets/app-icons/bsky/ios_icon_bluesky_legacy_dark.png',
              android:
                './assets/app-icons/bsky/android_icon_bluesky_legacy_dark.png',
              prerendered: true,
            },
            bluesky_testflight: {
              ios: './assets/app-icons/bsky/ios_icon_bluesky_testflight.png',
              android:
                './assets/app-icons/bsky/android_icon_bluesky_testflight.png',
              prerendered: true,
            },

            /**
             * Bluesky+ core set
             */
            // core_aurora: {
            //   ios: './assets/app-icons/ios_icon_core_aurora.png',
            //   android: './assets/app-icons/android_icon_core_aurora.png',
            //   prerendered: true,
            // },
            // core_bonfire: {
            //   ios: './assets/app-icons/ios_icon_core_bonfire.png',
            //   android: './assets/app-icons/android_icon_core_bonfire.png',
            //   prerendered: true,
            // },
            // core_sunrise: {
            //   ios: './assets/app-icons/ios_icon_core_sunrise.png',
            //   android: './assets/app-icons/android_icon_core_sunrise.png',
            //   prerendered: true,
            // },
            // core_sunset: {
            //   ios: './assets/app-icons/ios_icon_core_sunset.png',
            //   android: './assets/app-icons/android_icon_core_sunset.png',
            //   prerendered: true,
            // },
            // core_midnight: {
            //   ios: './assets/app-icons/ios_icon_core_midnight.png',
            //   android: './assets/app-icons/android_icon_core_midnight.png',
            //   prerendered: true,
            // },
            // core_flat_blue: {
            //   ios: './assets/app-icons/ios_icon_core_flat_blue.png',
            //   android: './assets/app-icons/android_icon_core_flat_blue.png',
            //   prerendered: true,
            // },
            // core_flat_white: {
            //   ios: './assets/app-icons/ios_icon_core_flat_white.png',
            //   android: './assets/app-icons/android_icon_core_flat_white.png',
            //   prerendered: true,
            // },
            // core_flat_black: {
            //   ios: './assets/app-icons/ios_icon_core_flat_black.png',
            //   android: './assets/app-icons/android_icon_core_flat_black.png',
            //   prerendered: true,
            // },
            // core_classic: {
            //   ios: './assets/app-icons/ios_icon_core_classic.png',
            //   android: './assets/app-icons/android_icon_core_classic.png',
            //   prerendered: true,
            // },
          },
        ],
        ['expo-screen-orientation'],
        [
          'expo-location',
          {
            locationWhenInUsePermission:
              'Bluesky uses your approximate location via GPS to determine the content and features available in your region.',
            locationAlwaysAndWhenInUsePermission: false,
            locationAlwaysPermission: false,
            motionUsagePermission: false,
            locationFullAccuracyPermission: false,
            isIosReducedAccuracyByDefault: true,
          },
        ],
        [
          'expo-contacts',
          {
            contactsPermission:
              'I agree to allow Bluesky to use my contacts for friend discovery until I opt out.',
          },
        ],
      ],
      extra: {
        eas: {
          build: {
            experimental: {
              ios: {
                // appExtensions: [
                //   {
                //     targetName: 'Share-with-Bluesky',
                //     bundleIdentifier: env.WITCHSKY_BUNDLE_ID ? `${env.WITCHSKY_BUNDLE_ID}.Share-with-Bluesky` : 'app.witchsky.Share-with-Bluesky',
                //     entitlements: {
                //       'com.apple.security.application-groups': [
                //         process.env.WITCHSKY_BUNDLE_ID ? `group.${process.env.WITCHSKY_BUNDLE_ID}` : 'group.app.witchsky',
                //       ],
                //     },
                //   },
                //   {
                //     targetName: 'BlueskyNSE',
                //     bundleIdentifier: process.env.WITCHSKY_BUNDLE_ID ? `${process.env.WITCHSKY_BUNDLE_ID}.BlueskyNSE` : 'app.witchsky.BlueskyNSE',
                //     entitlements: {
                //       'com.apple.security.application-groups': [
                //         process.env.WITCHSKY_BUNDLE_ID ? `group.${process.env.WITCHSKY_BUNDLE_ID}` : 'group.app.witchsky',
                //       ],
                //     },
                //   },
                //   {
                //     targetName: 'BlueskyClip',
                //     bundleIdentifier: process.env.WITCHSKY_BUNDLE_ID ? `${process.env.WITCHSKY_BUNDLE_ID}.AppClip` : 'app.witchsky.AppClip',
                //   },
                // ],
              },
            },
          },
          projectId: 'da056e41-38f9-4fee-a534-b9c5891f9c8d',
        },
      },
      experiments: {
        baseUrl: '/static',
        /*
         * The EAS build cache is keyed by the native fingerprint, which
         * ignores JS. Release builds embed the JS bundle, so the local
         * production build script turns it off to get the current code.
         */
        buildCacheProvider: process.env.WITCHSKY_NO_BUILD_CACHE
          ? undefined
          : 'eas',
      },
    },
  }
}
