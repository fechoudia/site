# Fechou Dia — site

Landing page for Fechou Dia, a service that sets up AI agents for the back office of small Brazilian
businesses.

The site copy is in Brazilian Portuguese. Everything else in this repository is in English.

## How the page works

Scrolling is time: scenes change on a pinned stage and the camera dives through the agents' eyes. The page
falls back to a still version with the same agents when the visitor asks for reduced motion, is on a slow
connection, has no WebGL2 or no JavaScript.

## Getting started

```bash
npm install
npm run dev          # http://localhost:4320
npm run build        # static site in dist/
npm run preview      # serves dist/ at http://localhost:4321
npm run preview:lan  # same, reachable from other devices on the network
npm run format
```

Requires Node 20.19+ or 22.12+.

## Before publishing

Fill in `src/site.config.js`. While any value is still in `[brackets]`, the build warns and keeps search
engines out (`noindex` and a closed `robots.txt`), so an unfinished page is never indexed.

| Key            | What it is                                                                            |
| -------------- | ------------------------------------------------------------------------------------- |
| `DOMAIN`       | Public address. On Vercel it may stay unset: the project's production domain is used. |
| `SCHEDULE_URL` | Scheduling page opened by the main button (e.g. Cal.com)                              |
| `WHATSAPP_URL` | WhatsApp link (`https://wa.me/55...`)                                                 |
| `PRIVACY_URL`  | Privacy policy                                                                        |
| `CITY`, `CNPJ` | Shown in the footer                                                                   |

## Deploying

Every push to `main` builds a container image that waits for the owner's approval and then goes live on
the server. See [docs/deployment.md](docs/deployment.md).

The repository also works on [Vercel](https://vercel.com): `vercel.json` sets the build, clean URLs,
long-lived caching for hashed assets and security headers. Keep `deploy/nginx.conf` in step with it.

Every build also writes `robots.txt`, `sitemap.xml`, `llms.txt` and the structured data (business and
FAQ) read by search engines and AI assistants. See `build/plugins.js`.

## Measuring clicks

No tracker is installed. Every button and link fires one event that any analytics tool can listen to:

```js
addEventListener('fechoudia:click', (e) => console.log(e.detail)); // { action: 'schedule', place: 'hero' }
```

## Project structure

```
index.html, agendar.html, 404.html   pages
src/
  site.config.js     provisional values (name, links, city)
  journey/           main page: storyboard, transitions, 3D letters, navigation and styles
  schedule/          scheduling page: Cal.com calendar and the agents around it
  shared/
    engine/          small WebGL2 renderer for flat-coloured shapes
    agents/          the five agents: packed shapes, icons and how each one moves
    fonts/           Archivo, trimmed to what the site uses
build/               Vite plugins: site values, inlined CSS, SEO files
public/              files served as they are (icons, share image, photo)
library/             all 25 characters: source crops, icons and 3D models
tools/               scripts that generate assets, and a gallery of the library
deploy/              container server settings, stack recipe and check script
docs/                deployment notes
```

## Regenerating assets

Generated files are committed, so these are only needed when the source changes.

```bash
npm run assets:agents   # library/models -> src/shared/agents/agents.{bin,json}
npm run assets:fonts    # Archivo -> src/shared/fonts/archivo.woff2 and src/journey/glyphs.bin (needs uv)
```

`tools/model.py` rebuilds the icons and 3D models from the crops in `library/crops`. To use another
character on the site, change `AGENTS` in `tools/pack-agents.mjs`. Browse them all at `/tools/gallery/`
on the dev server.

Letters that can become 3D are listed in `LETTERS` in `tools/fonts.py`. If the copy gains a new
character, add it there and run `npm run assets:fonts`; until then the page falls back to plain text.

## Performance

- No framework and no 3D library at runtime: about 20 KB of JavaScript (gzip) for the main page.
- CSS is inlined, the font is preloaded and the 3D only starts loading after the first paint.
- The five agents weigh 36 KB together and the 3D letters 18 KB.
- Resolution adapts to the device, and rendering pauses when the tab is hidden.

Targets: LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1 on a mid-range phone.
