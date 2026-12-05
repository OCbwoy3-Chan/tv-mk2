import {onRequest as postEmbed} from './__embed/profile/[handleOrDID]/post/[rkey]'
import {onRequest as profileEmbed} from './__embed/profile/[handleOrDID]'
import {onRequestGet as webOAuthMetadata} from './oauth-client-metadata.json'
import {onRequestGet as nativeOAuthMetadata} from './oauth-client-metadata-native.json'
import {onRequestGet as themePage} from './profile/[name]/theme/[rkey]'
import {onRequestGet as themeImage} from './theme-og/[name]/[rkey]'
import {onRequestGet as videoGet, onRequestHead as videoHead} from './video/[did]/[cid]'

type Env = {ASSETS: {fetch(request: Request | URL): Promise<Response>}}
export type RouteContext = {
  request: Request
  env: Env
  params: Record<string, string>
  next(): Promise<Response>
  waitUntil(promise: Promise<unknown>): void
}

type Handler = (context: RouteContext) => Response | Promise<Response>

const routes: {
  path: RegExp
  all?: Handler
  GET?: Handler
  HEAD?: Handler
}[] = [
  {
    path: /^\/__embed\/profile\/(?<handleOrDID>[^/]+)\/post\/(?<rkey>[^/]+)\/?$/,
    all: postEmbed,
  },
  {path: /^\/__embed\/profile\/(?<handleOrDID>[^/]+)\/?$/, all: profileEmbed},
  {
    path: /^\/profile\/(?<name>[^/]+)\/theme\/(?<rkey>[^/]+)\/?$/,
    GET: themePage,
  },
  {path: /^\/theme-og\/(?<name>[^/]+)\/(?<rkey>[^/]+)\/?$/, GET: themeImage},
  {
    path: /^\/video\/(?<did>[^/]+)\/(?<cid>[^/]+)\/?$/,
    GET: videoGet,
    HEAD: videoHead,
  },
  {path: /^\/oauth-client-metadata\.json\/?$/, GET: webOAuthMetadata},
  {path: /^\/oauth-client-metadata-native\.json\/?$/, GET: nativeOAuthMetadata},
]

export default {
  fetch(
    request: Request,
    env: Env,
    ctx: {waitUntil(promise: Promise<unknown>): void},
  ) {
    const pathname = new URL(request.url).pathname
    const next = () => env.ASSETS.fetch(request)

    for (const route of routes) {
      const match = route.path.exec(pathname)
      if (!match) continue

      const handler =
        route.all ??
        (request.method === 'GET' || request.method === 'HEAD'
          ? route[request.method]
          : undefined)

      if (handler) {
        return handler({
          request,
          env,
          params: match.groups ?? {},
          next,
          waitUntil: promise => ctx.waitUntil(promise),
        })
      }
      break
    }

    return next()
  },
}
