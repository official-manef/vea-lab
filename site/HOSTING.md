# Hosted site checks

The [offline export](../README.md#how-the-site-is-built) embeds its fonts and has no analytics code. The Vercel build tests that export, then changes only the hosted copy. Three committed WOFF2 fonts move to same-origin URLs named by SHA-256. The build reverses each substitution in memory and checks the bytes. Only hashed font paths receive immutable caching. Keep avatars inline and leave the file viewer untouched.

## Analytics controls

A production build reads the public `VEA_GA4_MEASUREMENT_ID` variable. An absent value leaves analytics out. A different stream or malformed value fails the build. Before reviewing a new stream digest in `analytics.py`, verify that Enhanced Measurement, Google Signals, advertising, user-provided data collection and linked tags are off. To remove analytics, unset the production variable and rebuild under the normal release process. Previews and standalone packages ignore the variable.

On the canonical host, visitors can allow, decline or turn off analytics in the footer. The choice uses local browser storage. With no choice or unavailable storage, the tag stays off. After opt-in, a sandboxed frame loads the tag with no referrer. It gets a fixed public page title and path. It has no access to the host DOM or its cookies. Leaving the page or revoking consent removes the frame. Separate visits may be counted independently.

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
