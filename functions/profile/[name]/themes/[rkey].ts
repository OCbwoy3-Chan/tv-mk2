import {html} from '../../../_shared/profile-embed.ts'
import {type RouteContext} from '../../../worker'

export const onRequestGet = async (context: RouteContext) => {
  // Browser navigations already fetch the collection in the app.
  if (context.request.headers.get('Sec-Fetch-Mode') === 'navigate') {
    return context.next()
  }

  const url = new URL(
    'https://slingshot.microcosm.blue/xrpc/com.atproto.repo.getRecord',
  )
  url.searchParams.set('repo', String(context.params.name))
  url.searchParams.set('collection', 'app.witchsky.theme.collection')
  url.searchParams.set('rkey', String(context.params.rkey))
  const [base, response] = await Promise.all([
    context.next(),
    fetch(url, {signal: AbortSignal.timeout(5000)}).catch(() => undefined),
  ])
  if (!base.ok || !response?.ok) return base
  try {
    const {uri, value} = await response.json<{
      uri: string
      value: {name: string; description?: string}
    }>()
    if (typeof value?.name !== 'string') return base
    const description =
      value.description ||
      `A theme collection by ${context.params.name} on TennaParty`
    const meta = html`
      <meta property="og:site_name" content="TennaParty" />
      <meta property="og:type" content="website" />
      <meta property="og:title" content="${value.name}" />
      <meta property="og:description" content="${description}" />
      <meta name="twitter:card" content="summary" />
      <meta name="at:canonical" content="${uri}" />
    `
    return new HTMLRewriter()
      .on('title', {
        element: el =>
          el.setInnerContent(`${value.name} – TennaParty theme collection`),
      })
      .on('meta[name="description"]', {
        element: el => el.setAttribute('content', description),
      })
      .on('head', {element: el => el.append(meta.toString(), {html: true})})
      .transform(base)
  } catch {
    return base
  }
}
