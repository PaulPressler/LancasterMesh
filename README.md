# Lancaster Mesh

This local website introduces a volunteer-built MeshCore community around Lancaster, Ohio, with a service area extending from Lithopolis to Logan. The site uses OKI Mesh’s public resources and directs visitors to its existing regional community.

## Run locally

Use Node.js 22 or newer. In the project directory, run the following commands and open [the local preview](http://localhost:1313/).

```sh
npm ci
npm run dev
```

The initial dependency install needs internet access. The landing page, terrain map, and saved snapshot work locally once dependencies are installed. The dev server binds to `127.0.0.1`. `npm run build` creates the static site in `public/`. To build for a different origin or subdirectory, set `baseURL` in `hugo.yaml` or pass `npm run build -- --baseURL https://example.com/subdirectory/`.

GitHub Actions builds, tests, and deploys the site on pushes to `main`. The public site uses the repeater snapshot committed to the repository. [Lancaster Mesh public preview](https://paulpressler.github.io/LancasterMesh/)

```sh
npm test
npm run refresh:data
npm run refresh:data -- --force
```

The refresh command needs internet access. The site uses the included snapshot until a refresh succeeds. Refreshes within 15 minutes can reuse the previous snapshot. `--force` bypasses that cache. `npm test` checks boundary filtering, pagination, and aggregation.

## Edit the site

| File or directory | Purpose |
| --- | --- |
| `data/site.yaml` | Brand, navigation, community links, section copy, towns, and network settings |
| `content/_index.md` | Markdown for use cases and delivery expectations |
| `layouts/` | Hugo landing page and shared icon markup |
| `assets/css/site.css` | Tailwind CSS 4 entry point, theme tokens, and component styles |
| `static/js/` | Vanilla JavaScript for navigation, themes, Leaflet, and the demo form |
| `static/maps/service-area.geojson` | The map outline and repeater count use a 15-mile radius centered just southeast of Lancaster to include Lithopolis and Logan, represented as a GeoJSON polygon in longitude, latitude order. |
| `scripts/corescope.mjs` | CoreScope adapter, geographic filtering, and privacy-preserving aggregation |
| `scripts/refresh-network.mjs` | On-demand refresh and atomic replacement of the public snapshot |
| `static/network/snapshot.json` | Versioned site data that the browser reads without a CoreScope connection |

The contact form is a demonstration. The browser holds entries and a proposed pin in page memory while a visitor tries the form. Demo submission clears both. The form has no endpoint, its controls have no submission names, and the optional pin picker uses only local map assets. The theme preference is the only value this site writes to browser storage. The Fairfield County channel on the OKI Mesh Discord is the route for real inquiries and donations.

## CoreScope and coverage

The following responses were checked against `map.okimesh.org` on December 23, 2026. All four requests returned HTTP 200 and JSON. Requests with the localhost preview as their origin had no `Access-Control-Allow-Origin` header. The browser reads a same-origin snapshot while the refresh command fetches CoreScope directly. See the [CoreScope source](https://github.com/OKI-Mesh/CoreScope) and [OKI Mesh documentation](https://docs.okimesh.org/).

| Verified route | Observed response and use |
| --- | --- |
| [`GET /api/stats`](https://map.okimesh.org/api/stats) | Object with dataset-wide `totalNodes`, `totalTransmissions`, `totalObservations`, and role `counts`. These totals do not feed local metrics. |
| [`GET /api/config/regions`](https://map.okimesh.org/api/config/regions) | Object keyed by configured region codes, including `CMH`. The refresh uses geographic filtering across the public repeater list. |
| [`GET /api/config/areas`](https://map.okimesh.org/api/config/areas) | Empty array when verified. The project supplies its own service area in GeoJSON. |
| [`GET /api/nodes?role=repeater&region=CMH&limit=5`](https://map.okimesh.org/api/nodes?role=repeater&region=CMH&limit=5) | Object with `nodes`, `total`, `counts`, and `has_more`. Repeater records included `public_key`, `role`, nullable `lat` and `lon`, and `last_seen`. The refresh also verified unscoped requests with `limit`, `offset`, and `sortBy=name`. |

**Known repeaters** counts unique repeater records with public coordinates inside the approximate polygon. **Recently observed** counts those whose CoreScope `last_seen` falls within the configured window before the snapshot. **Latest repeater observation** is the latest valid local `last_seen`, and **Last data fetch** records when the snapshot was assembled. These are observations from the CoreScope feed. They cannot establish where relayed messages originated, measure continuous uptime, or rank local message traffic.

The refresh checks every page for completeness before publishing any change. Network timeouts, changing totals, and unrecognized response shapes preserve the previous snapshot. The UI flags snapshots older than the configured freshness window and shows unavailable metrics if there is no usable snapshot. If the upstream API moves or changes shape, update `network.apiBase` and the adapter. The browser schema is independent of the upstream response. After editing the boundary, run a refresh so the snapshot reflects it.

Map markers represent coarse grid cells at least 0.05° across. Reviewed public repeater aliases appear beside their group where space allows. Select any marker to see all its listed names, recent activity, and the latest observation in that area. To add a label, enter the CoreScope public key and a public display name without personal details under `network.publicRepeaterNames` in `data/site.yaml`, then refresh the snapshot. The snapshot excludes raw coordinates, node identifiers, and unreviewed upstream names. A boundary-adjacent cell with no eligible anchor can contribute to the count without a marker. Measured signal coverage is available on MeshMapper.

The map opens with Lithopolis, Lancaster, and Logan in view and has a separate 3 mi scale view centered on Lancaster. The community section and the map show progress from the same saved CoreScope snapshot.

The “Live activity” tab loads CoreScope’s live page centered on Lancaster when selected. Its position and zoom come from `coverage.liveEmbed` in `data/site.yaml`. The frame stays 640px wide or less because the live page hides its key and packet console at that width.

The “MeshMapper coverage” tab loads the read-only OKI Mesh embed around Lancaster when selected. Its sidebar labels the local counts as CoreScope observations. MeshMapper’s full map provides regional statistics through its Leaderboard menu. To add a tab, register its `id` and `label` in `coverage.views` in `data/site.yaml` and add a matching partial in `layouts/partials/coverage/`. The `coverage.measuredGeoJSON` setting can point to an authorized same-origin measurement layer. Local measured-coverage totals require an authorized data source such as the MeshMapper Coverage API. See the [MeshMapper embedding guide](https://wiki.meshmapper.net/embedding/), [regional statistics guide](https://wiki.meshmapper.net/leaderboards/), and [API access](https://wiki.meshmapper.net/api-keys/).

## Map and imagery sources

The local cartography is a simplified, gzipped GeoJSON extract of public OpenFreeMap vector tiles, styled in Leaflet. The relief image derives from elevations in the Terrarium tiles dataset. The browser makes no tile-service requests. Attribution is also visible on the maps. See [OpenStreetMap data and ODbL attribution](https://www.openstreetmap.org/copyright), [OpenFreeMap](https://openfreemap.org/), [OpenMapTiles](https://openmaptiles.org/), and [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/).

The site uses ten user-supplied images, cropped and sized for the web. Some were cropped and lightly edited with ChatGPT before being added. The group chat is an example conversation. The photo paths, alt text, and captions are in `data/site.yaml`.

The layout and typography drew on the [OKI Mesh site](https://okimesh.org/), its [website source](https://github.com/OKI-Mesh/oki-mesh-website), and its [design standard](https://github.com/OKI-Mesh/oki-mesh-website/blob/main/DESIGN.md). The standalone Hugo site keeps the map and data adapter separate from the presentation so terrain analysis, measured layers, and historical metrics can be added when suitable data is available.
