# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Single-page Hugo site (Tailwind CSS 4, Leaflet, vanilla ES modules) for a volunteer MeshCore radio community around Lancaster, Ohio. `README.md` documents the CoreScope API responses, metric definitions, and map data sources in detail.

## Commands

Requires Node.js 22+. Hugo comes from the `hugo-extended` npm package.

```sh
npm ci
npm run dev                                        # http://localhost:1313/
npm run build                                      # static site in public/
npm run build -- --baseURL https://example.com/sub/  # extra args pass through to Hugo
npm test                                           # node --test
node --test --test-name-pattern="pagination"       # single test by name
npm run refresh:data                               # refetch the CoreScope snapshot (needs internet)
npm run refresh:data -- --force                    # ignore the 15-minute cache
```

There is no linter. Tests cover only `scripts/corescope.mjs`; layout and browser changes need checking in the dev server.

Pushing to `main` tests, builds, and deploys to GitHub Pages. CI does not refresh network data: the live site shows whatever `static/network/snapshot.json` is committed.

## Architecture

**Build.** Use the npm scripts, not `hugo` directly. `scripts/site.mjs` copies Leaflet and the IBM Plex fonts out of `node_modules` and compiles `assets/css/site.css` into `.cache/site`, then runs Hugo, which mounts that directory at `/build/` (see `hugo.yaml`). In dev it also runs the Tailwind watcher.

**Content.** `data/site.yaml` holds most copy, links, images, and settings, and feeds two consumers: `layouts/index.html` (as `hugo.Data.site`) and `scripts/refresh-network.mjs`. Elsewhere in the YAML, `link:` values are keys into the top-level `links` map, and `icon:` values must match a branch in `layouts/partials/icon.html` (an unknown name renders an empty SVG). Some copy is hard-coded in the layouts, including the 15-mile radius in both coverage partials, so check there too when changing wording or the service area.

**Network data.** CoreScope sends no CORS headers, so the browser never calls it:

1. `refresh-network.mjs` fetches every repeater page, then `summarizeRepeaters` in `corescope.mjs` filters to `static/maps/service-area.geojson` and aggregates into grid cells.
2. The result atomically replaces `snapshot.json`. Any fetch or validation failure leaves the previous snapshot in place.
3. `static/js/site.js` validates and renders the snapshot; `static/js/maps.js` draws the markers.

The snapshot format is versioned separately from the upstream API. If it changes, update `schemaVersion` in `corescope.mjs` and the check in `renderSnapshot` together. After changing the boundary, `activeHours`, `gridDegrees`, or `publicRepeaterNames`, run a refresh and commit the snapshot. Those inputs are part of its cache signature, so `--force` is not needed.

**Browser config.** `layouts/index.html` serializes selected `coverage` settings into the `#map-config` JSON script tag that `site.js` reads. A new setting must be added to that `dict` to reach the browser.

**Coverage tabs.** Each entry in `coverage.views` needs a matching `layouts/partials/coverage/<id>.html`. Third-party embeds go inside `<template data-map-embed>` so they load only when their tab is selected.

**Theming.** Dark is the default; light overrides the CSS variables under `[data-theme="light"]`. Leaflet layer colors are set in `maps.js` and update on the `lancaster-themechange` event, so map color changes may be needed in both places.

## Constraints to preserve

- **Repeater privacy.** The public snapshot must not contain raw coordinates, node identifiers, or unreviewed upstream names. Names appear only through the reviewed `network.publicRepeaterNames` list, the grid must be at least 0.05°, and marker anchors are derived from the grid and boundary alone.
- **Contact form is a demo.** It has no endpoint, its inputs have no `name` attributes, and entries stay in page memory. The theme preference is the only value the site writes to browser storage.
- **Local maps.** The Leaflet maps use only bundled assets and make no tile-service requests. Keep the attribution in `maps.js`.
- **Subdirectory hosting.** GitHub Pages serves the site under `/LancasterMesh/`, so pass asset paths through `relURL` in templates.
- **Observation wording.** Counts are CoreScope observations. Copy should not present them as uptime, message traffic, or measured signal coverage.
