# Sound route deployment

The production image serves `/sounds/<hostname>/<path>` on the app origin. nginx forwards GET and HEAD for the four configured HTTPS hosts and verifies their TLS certificates. It preserves escaped paths, refuses ambiguous paths and upstream redirects, and preserves the Shabda query. Static CDN, GitHub Pages and raw GitHub requests use a query-free upstream URL and cache key. The route supports single byte ranges and anonymous CORS.

Sound downloads are limited to 30 requests per second with a burst of 60 and 24 concurrent requests per connecting address. Over-limit downloads return HTTP 429. Behind a reverse proxy, requests that share its connection address share these limits. The container uses its actual peer address and ignores client-supplied forwarding headers.

Compose mounts a persistent `sound-cache` volume at `/var/cache/scoreweave/sounds`. To use a dedicated host directory, set `SCOREWEAVE_SOUND_CACHE_SOURCE` to its absolute path before starting Compose. A fresh named volume picks up the image directory's ownership. With rootless Podman, prepare the bind mount with `podman unshare chown 101:0 "$SCOREWEAVE_SOUND_CACHE_SOURCE"` as the service account. Compose applies a private SELinux label. Use a directory reserved for this service. The image healthcheck verifies that the cache is writable and the app responds on port 8080. Keep the root filesystem read-only and the existing 8 MiB `/tmp` mount. Cached responses and their in-progress writes use the cache volume.

nginx uses a **1 GiB eviction target**. Back the production cache with a **1.25 GiB hard filesystem limit**, using a dedicated filesystem or a directory with a project quota. nginx evicts least-recently-used entries asynchronously, so active writes can exceed the nginx target. The filesystem limit bounds that temporary overage. A standard Compose named volume uses its backing filesystem's storage limits. The cache can start empty. nginx only stores successful data requested by clients and does not prefetch map entries.

The container uses its runtime's DNS resolver and the system CA store. Production needs DNS and outbound HTTPS to the four upstream hosts. Static pages can be served without working upstream access.

Run `tools/test-sound-route <locally-built ScoreWeave image>` with rootless Podman and OpenSSL. The test uses a local Node image and an isolated Podman network with a TLS mock. It lowers each download limit separately to exercise rejection and scales the cache target to 1 MiB on a 2 MiB test filesystem for the eviction check.

Security headers, the Content Security Policy and the optional `SCOREWEAVE_HSTS_MAX_AGE` setting are described in [docs/security-headers.md](../docs/security-headers.md). The same test checks them.
