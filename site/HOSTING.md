# Hosted site checks

The canonical site uses Cloudflare Workers. The commands here build and test static assets and legacy Vercel-compatible handlers. They do not deploy or reconstruct the active Worker adapter. Before a release compare the adapter, bindings, current version and rollback version against Cloudflare. Never serve the runtime or API source as public assets. Treat the analytics section below as an optional test configuration. The production check on 2026-12-29 UTC found the separate GA relay disabled and an edge-injected Cloudflare Insights script. Neither a click nor a script tag proves receipt.

The [offline export](../README.md#how-the-site-is-built) embeds its fonts and has no analytics code. The Vercel build tests that export, then changes only the hosted copy. Three committed WOFF2 fonts move to same-origin URLs named by SHA-256. The build reverses each substitution in memory and checks the bytes. Each hosted page preloads its three fonts with anonymous CORS and an explicit no-referrer policy before the inline font rules. This keeps query strings out of font requests in Chromium. Only hashed font paths receive immutable caching. Keep avatars inline and leave the file viewer untouched.

## Analytics controls

These controls apply to the optional Google Analytics integration in the
hosted build. The Cloudflare edge can add its own Web Analytics beacon after
the Worker serves a page. We observed the Cloudflare Insights script on the
public home page on 2026-12-31. An offline export cannot verify edge settings
or prove that requests were sent. Check the live HTML and browser network
log separately, without submitting user data. Keep test runs isolated from
analytics endpoints. Never describe an absent Google tag as proof that the
site makes no third-party requests.

A production build reads the public `VEA_GA4_MEASUREMENT_ID` variable. An absent value leaves Google Analytics out. A different stream or malformed value fails the build. Before reviewing a new stream digest in `analytics.py`, verify that Enhanced Measurement, Google Signals, advertising, user-provided data collection and linked tags are off. To remove analytics, unset the production variable and rebuild under the normal release process. Previews and standalone packages ignore the variable.

When this integration is enabled, visitors can allow, decline or turn off Google Analytics in the footer. The choice uses local browser storage. With no choice or unavailable storage, the tag stays off. After opt-in the page loads a sandboxed HTML file from `https://vea-lab.vercel.app/vea-assets/measure.html`, the separate default origin on the same production project. Keep this alias on the same release as the canonical site. Requests omit the referrer. Only a direct message from the canonical parent and an approved page key can start the SDK. The script maps each key to constant metadata. It cannot access the host DOM or its cookies.

The tag uses session cookies partitioned by the browser. Browsers that block storage or the tag may be absent from reports. Withdrawal disables requests, clears the two analytics cookies and removes the frame. The page sets `send_page_view` to false globally before initialization and again in the stream configuration. This prevents a second view for the frame. GA can estimate country and city. Source attribution is limited because raw referrers, search parameters and fragments stay out of the payload.

As a VEA privacy policy, Global Privacy Control (`true`) and Do Not Track (`1` or `yes`) override opt-in. VEA blocks the analytics frame if a signal getter throws, discards any readable saved grant when possible and leaves a saved decline in place. It checks again on tab visibility changes and back/forward cache restoration. Turning a signal off does not itself grant consent. These checks cover browser-exposed signals. A browser that exposes neither signal still needs an affirmative choice.

Only `/`, `/guide`, `/panduan`, `/agen`, `/prompts`, `/benchmarks` and `/pilot` can send a manual `page_view`. The only other actions sent by the site are `github_click`, `install_click`, `guide_click`, `copy_attempt` and `download_attempt`. A click does not establish that an install, copy or download succeeded.

## Reproduce the checks

Use a fresh Lab checkout, Python 3.10+, Node 18+ and a local Chromium executable. Set `CORE` to a checkout of the pinned Core revision and `CHROME` to the executable. The hosted build fetches the public Core pin. The browser test supplies a synthetic tag and intercepts its requests.

```sh
work=$(mktemp -d)
python3 -B site/package.py "$CORE" "$work/offline"
python3 -B site/test_analytics.py --fixture "$work/offline" "$work/fixture"
VERCEL_ENV=preview python3 -B site/vercel_build.py
node site/test_browser.mjs "$CHROME" "$work/fixture" "$work/captures" "$work/offline" public
```

Inspect the mobile and desktop screenshots and the consent controls. The local HTTP comparison reports response body bytes and reuse of fonts. Measure real loading performance separately. The simulated tag checks the data sent by our code and cannot establish delivery to Google. After release approval, verify the deployed revision and canonical routes, then use an isolated, consenting, labeled test visit to check receipt. Keep real visitor data out of test records.

[Google basic consent mode](https://developers.google.com/tag-platform/security/guides/consent?consentmode=basic) · [Manual page views](https://developers.google.com/analytics/devguides/collection/ga4/views)

## Hosted discovery checks

The two guides and the benchmark report use Google's documented [Article type](https://developers.google.com/search/docs/appearance/structured-data/article). Check the live URLs with the Rich Results Test after markup changes. Valid markup alone cannot guarantee a search appearance.

The hosted Prompt Studio and leaderboard load fonts from their own origin. The offline versions keep embedded fonts and the data-only font policy. The browser check loads every declared font on both pages at mobile and desktop widths.

Only the production build publishes the public [IndexNow verification file](https://www.indexnow.org/documentation) at the site root. Its filename is the public identifier followed by `.txt` and its body is the same identifier with no newline. The build makes no submission. For an approved notification, verify the live file, include only changed canonical public URLs on `vea.manef.dev`, and record the response. A 202 leaves key validation pending. Neither a 200 nor a 202 proves indexing.
