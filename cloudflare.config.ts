import {bindings, defineConfig, defineWorker} from 'cf/config'

import * as entrypoint from './functions/worker.ts' with {type: 'cf-worker'}

const hosts = {
  main: 'tenna.party',
  beta: 'dev.tenna.party'
}

export default defineConfig(({mode = 'main'}) => {
  if (!Object.hasOwn(hosts, mode)) {
    throw new Error(`Unknown tenna.party deployment mode: ${mode}`)
  }

  return {
    worker: defineWorker({
      name: mode === 'main' ? 'tenna-party' : `tenna-party-${mode}`,
      entrypoint,
      compatibilityDate: '2026-12-05',
      domains: [hosts[mode as keyof typeof hosts]],
      env: {ASSETS: bindings.assets()},
      workersDev: false,
      previewUrls: false,
      observability: {
        enabled: true,
        redactQueryString: true,
        logs: {headSamplingRate: 0.01},
        traces: {enabled: true, headSamplingRate: 0.01},
      },
      assets: {
        notFoundHandling: 'single-page-application',
        runWorkerFirst: [
          '/__embed/profile/*',
          '/profile/*',
          '/profile/*/post/*',
          '/profile/*/theme/*',
          '/theme-og/*',
          '/video/*/*',
          '/oauth-client-metadata.json',
          '/oauth-client-metadata-native.json',
        ],
      },
    }),
  }
})
