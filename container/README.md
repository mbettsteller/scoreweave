# Sound route deployment

The production image serves `/sounds/<hostname>/<path>` on the app origin. nginx forwards GET and HEAD for the four configured HTTPS hosts and verifies their TLS certificates. The route preserves the escaped path and query and refuses ambiguous paths and upstream redirects. Responses are data for the browser to fetch. The route supports single byte ranges and anonymous CORS.

Compose mounts a persistent `sound-cache` volume at `/var/cache/scoreweave/sounds`. The unprivileged nginx user (container UID 101) needs write access there. A fresh named volume picks up the image directory's ownership. A host bind mount must be writable by the mapped UID and labeled for container access when the host uses SELinux. Keep the root filesystem read-only and the existing 8 MiB `/tmp` mount. Cached responses and their in-progress writes use the cache volume.

Start with a **1 GiB nginx eviction target**. Provision the production cache on a dedicated filesystem or under a **1.25 GiB hard filesystem quota**. nginx evicts least-recently-used entries asynchronously, so active writes can exceed the nginx target. The filesystem limit bounds that temporary overage as well. A standard Compose named volume provides persistence and uses its backing filesystem's storage limits. The host can quota that volume directory or override the cache mount with a quota-backed bind mount. The cache can start empty. nginx only stores successful data requested by clients and does not prefetch map entries.

The container uses its runtime's DNS resolver and the system CA store. Production needs DNS and outbound HTTPS to the four upstream hosts. Static pages can be served without working upstream access.

Run `tools/test-sound-route <locally-built ScoreWeave image>` with rootless Podman and OpenSSL. The test uses a local Node image and an isolated Podman network with a TLS mock. It scales the cache target to 1 MiB and uses a 2 MiB test filesystem for the eviction check.
