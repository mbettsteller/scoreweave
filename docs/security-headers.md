# Security headers

The production image (`container/nginx.conf`) sends these headers on every response it builds: pages, hashed assets, the offline worker, error replies and the `/sounds/` route.

| Header | Value | Why |
| --- | --- | --- |
| `X-Content-Type-Options` | `nosniff` | Browsers keep the declared type. |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | The learner's code lives in the URL fragment, which is never sent in a Referer. Other sites get the origin only. |
| `Permissions-Policy` | `microphone=(self)`, and camera, geolocation, payment, USB, serial, MIDI, Bluetooth and display capture denied | Recording a Voice Sound is the only powerful feature. |
| `X-Frame-Options` | `DENY` | Older browsers. |
| `Content-Security-Policy` | `frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'` (pages only) | Directives that cannot break a working page. `frame-ancestors` is ignored in a Report-Only policy, so it is enforced here. |
| `Content-Security-Policy-Report-Only` | the full policy (pages only) | See below. |

The `/sounds/` route keeps its own `sandbox; default-src 'none'` policy and does not get the app policy. Its CORS and cache headers are unchanged.

`noindex, nofollow` stays where it was: a `robots` meta tag in `index.html` and `robots.txt`. No header touches indexing.

## Where the headers live

- `container/security-headers.conf`: headers for every response. nginx drops inherited `add_header` lines in any block that sets its own, so `nginx.conf` and `sound-route.conf` include this file in each such block. Add a new location with its own headers and you must include it there too.
- `container/app-policy.conf`: the Content Security Policy, included only at server level.
- `container/start-nginx`: writes the optional HSTS header (below).

## Content Security Policy

The full policy is sent as Report-Only:

```
default-src 'self'; script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval' data:; worker-src 'self' data: blob:;
style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' data: blob:;
connect-src 'self' data: blob:; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self';
frame-ancestors 'none'
```

Measured on the build of 4 December 2026, serving `dist/` with this policy enforced (Content-Security-Policy, not Report-Only) and running the whole Playwright suite in Chromium, including the local-only tests with the test microphone and the audio analyser: the suite passes and Chromium logs no violation.

What the policy has to allow, each checked by removing it and watching tests fail:

- `'unsafe-eval'`: Strudel evaluates the learner's code and the bundle has direct `eval` call sites. Without it the instrument demo, a sound preview and the offline sound test fail.
- `data:` in `script-src`: the AudioWorklet modules and WebAssembly are loaded from `data:` URLs. This confirms that `AudioWorklet.addModule` follows `script-src`. Without `data:` the sound preview fails.
- `'wasm-unsafe-eval'`: WebAssembly instantiation.
- `blob:` in `script-src` is not needed. `worker-src 'self'` alone also passed in those tests; `data:` and `blob:` stay there as headroom for flows the suite does not reach.
- Sounds come from `/sounds/` on the same origin, so `connect-src 'self'` is enough. No third-party host is needed.

### Why it is not enforced yet

The measurement did not cover the real microphone prompt on a phone, the offline service worker under the policy (the offline specs run their own server), or the real sound route in a browser (the policy test uses a stub). `'unsafe-eval'` also means the script-src gives little protection against injected script, so enforcing it earns less than the other headers. To enforce: serve it as `Content-Security-Policy` on a playtest, record a voice, play a Mission with sounds and go offline on one phone and one laptop, then swap the header name in `app-policy.conf`.

## HSTS

HSTS is off. `container/start-nginx` adds `Strict-Transport-Security: max-age=<n>` to every response when the container starts with `SCOREWEAVE_HSTS_MAX_AGE=<n>` (seconds, digits only; anything else stops the container). `compose.yaml` passes the variable through and defaults it to empty.

Set it only when the public domain serves HTTPS only and a rollback to HTTP is out of the question. A browser that has seen the header refuses plain HTTP for that long. Start with `300`, raise it to a day, then a month. There is deliberately no `includeSubDomains` and no `preload`; add them in the edge or here only as a separate decision.

## Checks

`tools/test-sound-route <image>` runs `tools/sound-route/check.mjs` against a built image. It checks all of the above: the full set on a page, a hashed asset, the worker, a 404, the rejected sound paths, a preflight and a redirect reply; one copy of each header; both policies on pages; no app policy on sounds; `noindex` still in the page and no `X-Robots-Tag`; no HSTS by default; and HSTS on every response once the variable is set.
