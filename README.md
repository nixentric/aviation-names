# aviation-names

Fast, offline airport & airline name lookup by IATA code.

```ts
import { airport, airline } from "aviation-names";

airport("CGK");
// "Soekarno-Hatta International Airport"

airline("GA");
// "Garuda Indonesia"
```

## Features

- **Instant** — O(1) key lookup, ~27M lookups/sec
- **Offline** — the dataset is bundled, nothing is fetched at runtime
- **No API** — no endpoint to call
- **No API key** — nothing to configure
- **No database** — no query layer, no connection
- **No network requests** — zero at runtime, ever
- **Global coverage** — 9,054 airports, 1,109 airlines
- **Lightweight** — 8.4 KB brotli for airlines alone, 86.3 KB for both
- **Zero runtime dependencies**
- **TypeScript** — full type declarations included
- **Browser compatible**
- **Next.js compatible**
- **Cloudflare Workers compatible**
- **Node.js compatible**
- **Bun compatible**

## Install

```bash
npm install aviation-names
```

## Usage

```ts
import { airport, airline } from "aviation-names";

airport("CGK");
// "Soekarno-Hatta International Airport"

airport("DPS");
// "I Gusti Ngurah Rai International Airport"

airline("GA");
// "Garuda Indonesia"

airline("QZ");
// "Indonesia AirAsia"
```

Lookups are case-insensitive and whitespace-tolerant:

```ts
airport("cgk");   // "Soekarno-Hatta International Airport"
airport(" CGK "); // "Soekarno-Hatta International Airport"

airline("ga");    // "Garuda Indonesia"
airline(" GA ");  // "Garuda Indonesia"
```

Unknown or malformed codes return `null` rather than throwing:

```ts
airport("ZZZ"); // null
airline("ZZ");  // null
airport("");    // null
```

## Granular imports

Import only the dataset you need. An airline-only consumer never pays for the
airport data.

```ts
import { airport } from "aviation-names/airport";
```

```ts
import { airline } from "aviation-names/airline";
```

## API

```ts
airport(code: string): string | null;
airline(code: string): string | null;
```

Both normalize input with `trim` then `toUpperCase`. Both return `null` for
unknown codes, empty strings, wrong-length codes, and non-string values passed
from untyped JavaScript.

## Runtime updater

The main package (`aviation-names`, `aviation-names/airport`, and
`aviation-names/airline`) never makes network requests. If you want to pick up
daily dataset updates at runtime without waiting for a new package release,
import the opt-in `aviation-names/updater` subpath:

```ts
import { createUpdater } from "aviation-names/updater";

const updater = createUpdater({
  targets: ["airport", "airline"], // default; choose one or both
  ttlMs: 24 * 60 * 60 * 1000,      // default: 24 hours
});

// Before sync(), lookups fall back to the bundled offline dataset:
updater.airport("CGK"); // "Soekarno-Hatta International Airport"
updater.airline("GA");  // "Garuda Indonesia"

// Fetch fresh snapshots from jsDelivr (cached for ttlMs; concurrent calls deduplicate):
const result = await updater.sync();
// { updated: true, airportsCount: ..., airlinesCount: ..., syncedAt: ... }

// Bypass the TTL cache when you need an immediate refresh:
await updater.sync({ force: true });

// Check npm manifest metadata on jsDelivr for a newer package version:
const update = await updater.checkForUpdate();
// { currentVersion: "...", latestVersion: "...", updateAvailable: boolean }

// Discard synced data and revert lookups to the bundled offline dataset:
updater.clear();
```

### Options & offline fallback

- `targets` (`("airport" | "airline")[]`, default `["airport", "airline"]`) —
  sync only the dataset(s) your app uses; non-targeted datasets continue using
  the bundled offline data.
- `ttlMs` (`number`, default `86400000` / 24h) — minimum interval between
  network fetches in `sync()`, unless `{ force: true }` is passed.
- `airportsUrl`, `airlinesUrl`, `manifestUrl` — override the default jsDelivr
  URLs (`DEFAULT_AIRPORTS_URL`, `DEFAULT_AIRLINES_URL`, `DEFAULT_MANIFEST_URL`).
- `fetch` — custom `fetch` implementation (defaults to `globalThis.fetch`).
- **Offline fallback** — `updater.airport()` and `updater.airline()` remain
  synchronous and always fall back to the bundled dataset before the first
  `sync()` or after `clear()`. If `sync()` fails (offline, HTTP error, or
  invalid payload), it never throws: it returns `{ updated: false, ..., error }`
  and keeps the previously synced data (or bundled fallback if never synced).
  Similarly, `checkForUpdate()` resolves with
  `{ currentVersion, latestVersion: null, updateAvailable: false }` on failure.

## Size

Measured on the built output, including the lookup code.

| Entry | Raw | Gzip | Brotli |
| --- | --- | --- | --- |
| `aviation-names/airport` | 239.6 KB | 92.1 KB | 78.5 KB |
| `aviation-names/airline` | 20.1 KB | 9.6 KB | 8.4 KB |
| `aviation-names` (both) | 258.6 KB | 100.8 KB | 86.3 KB |

## Performance

Run `npm run benchmark` to reproduce these on your own machine.

| Metric | Airport | Airline |
| --- | --- | --- |
| Entries | 9,054 | 1,109 |
| Module import | 2.50 ms | 0.74 ms |
| Index build (first lookup) | 2.24 ms | 0.23 ms |
| Throughput (1M lookups) | 26.8M ops/sec | 33.3M ops/sec |

The dataset is stored as a single packed string and indexed into a `Map` on the
first lookup. Importing the package without calling anything costs only the
string itself.

## Scope

This package does one thing:

```
IATA code in → human-readable name out
```

It deliberately does not provide flight status, routes, schedules, aircraft or
fleet data, coordinates, timezones, weather, geolocation, or fuzzy search.

## Data

| | Airports | Airlines |
| --- | --- | --- |
| Source | [OurAirports](https://ourairports.com/data/) | [Wikidata](https://www.wikidata.org/) P229 |
| Licence | Public domain | CC0 1.0 |
| Refreshed | Daily via CI | Daily via CI |

Dataset updates are fetched daily by a scheduled GitHub Action and, if the data
actually changed and every validation and test passes, published automatically
as a patch release. See [DATA_SOURCES.md](DATA_SOURCES.md) for the full
provenance, filtering rules and known limitations.

**An IATA airline designator does not imply IATA membership.** `aviation-names`
does not use IATA membership as an inclusion criterion, and is not affiliated
with or endorsed by IATA.

## Licence

MIT. Bundled data is public domain / CC0 — see [LICENSE](LICENSE).
