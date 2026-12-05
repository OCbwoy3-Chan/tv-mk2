# Cloudflare embed routing

Workers Static Assets serves ordinary `/profile/…` navigation from the SPA.
The embed handlers run on `/__embed/profile/…`, and theme share links have
their own Worker route in `cloudflare.config.ts`.

The public URL still needs Open Graph metadata when a social service fetches a
shared link. Configure one zone-level **URL Rewrite Transform Rule** before
deploying these routes.

## Transform Rule

In **Cloudflare Dashboard > tenna.party > Rules > Overview**, create a **URL
Rewrite Rule** named `Route link preview bots to embed functions`.

Use this custom filter expression:

```text
http.host eq "tenna.party"
and http.request.method in {"GET" "HEAD"}
and starts_with(http.request.uri.path, "/profile/")
and (
  lower(http.user_agent) contains "bluesky cardyb"
  or lower(http.user_agent) contains "discordbot"
  or lower(http.user_agent) contains "facebookexternalhit"
  or lower(http.user_agent) contains "linkedinbot"
  or lower(http.user_agent) contains "mastodon"
  or lower(http.user_agent) contains "skypeuripreview"
  or lower(http.user_agent) contains "slackbot"
  or lower(http.user_agent) contains "telegrambot"
  or lower(http.user_agent) contains "twitterbot"
  or lower(http.user_agent) contains "whatsapp"
)
```

Set **Path > Rewrite to > Dynamic** to:

```text
concat("/__embed", http.request.uri.path)
```

Preserve the query string. The rewrite is internal, so visitors and link
preview services continue to see the original `/profile/...` URL.

This uses no regular expressions and is available within the Transform Rules
allowance on Cloudflare's Free plan.

To prevent anyone from invoking the internal route directly, add a WAF custom
rule with action **Block** and this expression:

```text
starts_with(raw.http.request.uri.path, "/__embed/")
```

`raw.http.request.uri.path` remains the visitor's original path. It is
`/profile/...` for a request changed by the Transform Rule, but `/__embed/...`
for someone attempting to call the Worker route directly.

## Rollout and verification

During the [Workers cutover](deploy-web.md), verify the Transform Rule and then check both request paths.

```sh
# Browser navigation should bypass the Worker.
curl -I -H 'Sec-Fetch-Mode: navigate' -A 'Mozilla/5.0' https://tenna.party/profile/HANDLE

# A link preview is rewritten to the Worker.
curl -A 'Twitterbot/1.0' https://tenna.party/profile/HANDLE
```

Verify the crawler response contains the Open Graph tags with a GET request.
Repeat it in the same region and check `X-Witchsky-Embed-Cache`: the first
response should be `MISS` and a warmed response should be `HIT`.

In **Workers & Pages > tenna-party > Observability**, check that ordinary
profile navigation bypasses the Worker while rewritten crawler requests invoke
it. A cache hit skips the Bluesky API call and HTML rendering. Profile previews
are cached for one hour and immutable post previews for one day.

## AT Protocol tags

Post preview HTML includes `at:canonical` with the DID-based
`app.bsky.feed.post` URI and `at:author` with the author’s DID URI. The
ATProto Touchers Discord integration uses the canonical URI to look up the
post. These tags are part of the existing cached HTML response and use the
same AppView lookup as the Open Graph preview. There is no separate metadata
endpoint. If a separate Discord bot fetches the shared URL itself, its user
agent must match the Transform Rule to receive the server-rendered tags.

Normal profile and post navigation bypasses Worker code. Rewritten crawler
requests count toward Workers usage, including Cache API hits. Cache hits
avoid repeated AppView lookups and HTML generation.

## Open Graph fallback for video posts

A post with a video cannot use Open Graph alone. Discord switches to its player
layout whenever `og:video` or `twitter:card` is `player`, and that layout renders
the title but never the description, so the post text disappears. The preview is
therefore built as a [component embed](https://docs.discord.com/developers/link-previews/component-embeds):
a `<script id="discord:component-embed" type="application/json">` in `<head>`
whose container holds the author, the post text, and the video in a media
gallery. The Open Graph tags stay as a large card, Discord's documented fallback
when a component embed cannot be shown.

The post text is trimmed until the payload fits Discord's 3,000-byte limit. If
even the empty payload (`author avatar`, video, button) does not fit, the
component embed is omitted and the card carries the text instead.

Discord fetches the media itself, so the video URL must be playable: the PDS
serves blobs with `Content-Disposition: attachment` and without range support.
`functions/video/[did]/[cid].ts` re-serves the blob with a video content type,
`Accept-Ranges`, and range slicing for files up to 50 MB. The Worker handles `/video/*/*` and caches responses for a day, keyed by the
immutable blob URL.
