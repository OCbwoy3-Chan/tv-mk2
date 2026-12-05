# Deploy the web app

TennaParty builds its Expo export into `dist/`. Cloudflare Workers Static Assets
serves files and SPA navigation. The Worker handles embed previews, theme pages
and images, blob video GET and HEAD requests, and web and native OAuth metadata.
The iOS OAuth metadata remains a generated static file. Keep static header and
redirect rules in `web/_headers` and `web/_redirects` respectively. The web
build copies these files into `dist/` when present.

## Build and preview locally

Use Node.js 24.22.1 or later in the Node 24 series and the repository’s pnpm
version. The installed `cf` command uses `cloudflare.config.ts` for deployment
settings and the existing Wrangler bundler for the Worker and asset build.
`wrangler.config.ts` only points the bundler at the Expo output.

```sh
pnpm install --frozen-lockfile
EXPO_PUBLIC_ENV=production EXPO_PUBLIC_OAUTH_BASE_URL=https://tenna.party pnpm build-web
pnpm build-workers --mode main
pnpm exec cf dev --mode main
```

`build-workers` trims embedded source text from the public source maps to fit
the 25 MiB asset limit after the normal web build has finished. `cf build`
writes the deployable output to `.cloudflare/output/v1/` and needs no
Cloudflare credentials.

## Tangled CI

| Branch | Mode | Worker | Custom Domain |
| --- | --- | --- | --- |
| `main` | `main` | `tenna-party` | `tenna.party` |
| `dev` | `beta` | `tenna-party-beta` | `dev.tenna.party` |
| `witchsky-next` | `next` | `tenna-party-next` | `next.tenna.party` |
| `kris/fork` | `two` | `tenna-party-two` | `two.tenna.party` |

CI builds the selected mode on pushes in an AlmaLinux microVM so the Worker
toolchain has glibc. CI installs Node and pnpm into the runner’s
`$HOME/.local`. Once the hostnames are ready for cutover, set
`CLOUDFLARE_WORKERS_DEPLOY=1` in the Tangled pipeline secrets to publish
automatically. Set `CLOUDFLARE_ACCOUNT_ID` and a
`CLOUDFLARE_API_TOKEN` with Workers Scripts Write and the zone’s Workers
Routes Write permissions for Custom Domains. The same build mode must be
passed to `cf deploy --prebuilt`. CI tags the deployed Worker version with the
commit SHA.

## Pages cutover

Keep publishing disabled until the cutover. Confirm the four current Pages
domain mappings and capture their DNS settings for rollback. During the
approved cutover, release the hostname being moved from Pages and clear any
conflicting CNAME. Deploy the corresponding prebuilt mode with
`pnpm exec cf deploy --prebuilt --mode MODE`. Cloudflare provisions the Custom
Domain DNS record and certificate. Keep the Pages project available for
rollback by removing the Worker Custom Domain and restoring the previous
Pages mapping and DNS if needed.

Once `tenna.party` is attached, apply a minimum TLS version of 1.3 to that
hostname using an Advanced Certificate Manager subscription and a token with
the necessary zone permissions. This is a separate edge TLS setting. The
regular CI deployment does not modify it.

```sh
pnpm exec cf zones hostnames settings tls update tenna.party \
  --zone "$CLOUDFLARE_ZONE_ID" --setting-id min_tls_version \
  --body '{"value":"1.3"}'
```

If the zone lacks Advanced Certificate Manager, hostname-specific minimum TLS
requires enabling it. A zone-wide minimum also affects other proxied
hostnames.

After cutover, verify TLS 1.3 succeeds and a connection capped at TLS 1.2 fails.
Check SPA navigation, the service worker cache header, OAuth metadata, and the
[embed rewrite](cloudflare-embed-routing.md).

[Cloudflare Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/) ·
[Minimum TLS version](https://developers.cloudflare.com/ssl/edge-certificates/additional-options/minimum-tls/)
