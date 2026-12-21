# Deployment

The site runs as a container on the owner's server: an arm64 image on GHCR, a Compose stack rendered
onto the orphan `production` branch, and Doco-CD on the server pulling that branch. The CI never
reaches the server.

| What         | Value                                         |
| ------------ | --------------------------------------------- |
| Image        | `ghcr.io/fechoudia/site` (`linux/arm64`)      |
| Container    | `fechoudia`, port `8080`, plain HTTP          |
| Health check | `GET /healthz` answers `200` with `ok`        |
| Network      | external `proxy`, no published ports          |
| State        | none: no volume, no secrets, no env variables |

## Files

| File                             | Purpose                                                                         |
| -------------------------------- | ------------------------------------------------------------------------------- |
| `Dockerfile`                     | Builds `dist/` and serves it with nginx, as a non-root user (uid 101).          |
| `deploy/nginx.conf`              | Clean URLs, 404 page, cache, compression and security headers.                  |
| `deploy/compose.template.yml`    | Stack recipe. `__IMAGE__` is replaced with the approved digest.                 |
| `deploy/doco-cd.yml`             | Doco-CD settings, published as `.doco-cd.yml` on `production`.                  |
| `deploy/check.sh`                | Checks a running copy: `deploy/check.sh http://host:port`.                      |
| `.github/workflows/ci.yml`       | Formatting, dependency audit, image build and `check.sh` on every pull request. |
| `.github/workflows/release.yml`  | Verify, build, attest and promote on every push to `main`.                      |
| `.github/workflows/rollback.yml` | Reverts the latest commit of `production`, back to the previous image.          |

## Release pipeline

1. **verify**: everything in `ci.yml`.
2. **build**: pushes `ghcr.io/fechoudia/site:sha-<commit>` with a build provenance attestation.
3. **promote** (environment `production`): waits for the owner's approval, checks the attestation and
   commits the recipe with the image digest to `production` as `deploy: <short sha>`.

## Server

nginx on the server terminates TLS and forwards `fechoudia.com` to `http://fechoudia:8080` with
`X-Forwarded-Proto: https`. The container sends all security headers, including HSTS on HTTPS
requests, so the server must not add them again. HSTS leaves out `includeSubDomains` and `preload`,
which `vercel.json` has, because they bind every subdomain and are hard to undo.

HSTS starts at one day (`max-age=86400`) so the domain can still go back to a plain HTTP page. Raise it
to `63072000` in `deploy/nginx.conf` and `deploy/check.sh` once the site is stable.

## GitHub settings

On the free plan, artifact attestations and required reviewers only work in **public** repositories.
Make the repository public before the first release, or the pipeline stops before deploying.

1. **Environment `production`**: required reviewer (the owner), deployments from `main` only, and the
   secret `DEPLOY_KEY`: the private half of a deploy key with write access, created only for this.
2. **Ruleset on `production`**: restrict creations, updates and deletions, block force pushes; bypass
   for deploy keys only.
3. **Ruleset on `main`**: require a pull request and the `verify` check, block force pushes and deletion.
4. **Package**: GHCR creates it private. The server needs a read token, or the package made public.
