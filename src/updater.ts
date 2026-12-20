import { airline as bundledAirline } from "./airline.ts";
import { airport as bundledAirport } from "./airport.ts";
import pkg from "../package.json" with { type: "json" };

const DATA_CDN_BASE = "https://cdn.jsdelivr.net/gh/nixentric/aviation-names@main/generated";
const NPM_CDN_BASE = "https://cdn.jsdelivr.net/npm/aviation-names@latest";

export const DEFAULT_AIRPORTS_URL = `${DATA_CDN_BASE}/airports.json`;
export const DEFAULT_AIRLINES_URL = `${DATA_CDN_BASE}/airlines.json`;
export const DEFAULT_MANIFEST_URL = `${NPM_CDN_BASE}/package.json`;

const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;

export type DatasetTarget = "airport" | "airline";

export interface UpdaterOptions {
  /** Custom URL for the airports JSON map (`{ "CGK": "Soekarno-Hatta International Airport", ... }`). */
  airportsUrl?: string;
  /** Custom URL for the airlines JSON map (`{ "GA": "Garuda Indonesia", ... }`). */
  airlinesUrl?: string;
  /** Custom URL for the package manifest JSON (`{ "version": "1.1.27" }`). */
  manifestUrl?: string;
  /** Which datasets to sync. Defaults to `["airport", "airline"]`. */
  targets?: readonly DatasetTarget[];
  /** Minimum time in milliseconds before `sync()` fetches again unless `force: true`. Defaults to 24 hours. */
  ttlMs?: number;
  /** Custom `fetch` implementation (defaults to global `fetch`). */
  fetch?: typeof globalThis.fetch;
}

export interface SyncOptions {
  /** Bypass the TTL cache and fetch immediately. */
  force?: boolean;
}

export interface SyncResult {
  updated: boolean;
  airportsCount: number;
  airlinesCount: number;
  syncedAt: number | null;
  error?: Error;
}

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string | null;
  updateAvailable: boolean;
}

export interface AviationUpdater {
  airport(code: string): string | null;
  airline(code: string): string | null;
  sync(options?: SyncOptions): Promise<SyncResult>;
  checkForUpdate(): Promise<UpdateCheckResult>;
  clear(): void;
}

function parseDatasetMap(raw: unknown, codeLength: number, label: string): Map<string, string> {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error(`Invalid ${label} dataset: expected a JSON object.`);
  }

  const map = new Map<string, string>();
  for (const [rawCode, rawName] of Object.entries(raw)) {
    const code = rawCode.trim().toUpperCase();
    if (code.length !== codeLength || typeof rawName !== "string") continue;
    const name = rawName.trim();
    if (name.length > 0) {
      map.set(code, name);
    }
  }

  if (map.size === 0) {
    throw new Error(`Invalid ${label} dataset: no valid entries found.`);
  }

  return map;
}

function lookupFrom(
  remote: Map<string, string> | null,
  fallback: (code: string) => string | null,
  codeLength: number,
  code: string,
): string | null {
  if (typeof code !== "string") return null;
  const key = code.trim().toUpperCase();
  if (key.length !== codeLength) return null;
  if (remote !== null) {
    return remote.get(key) ?? null;
  }
  return fallback(key);
}

/**
 * Creates an opt-in runtime updater that keeps the synchronous `airport()` and
 * `airline()` lookups fresh from remote JSON snapshots while falling back to
 * the bundled offline dataset whenever offline or before the first sync.
 */
export function createUpdater(options: UpdaterOptions = {}): AviationUpdater {
  const airportsUrl = options.airportsUrl ?? DEFAULT_AIRPORTS_URL;
  const airlinesUrl = options.airlinesUrl ?? DEFAULT_AIRLINES_URL;
  const manifestUrl = options.manifestUrl ?? DEFAULT_MANIFEST_URL;
  const targets = new Set<DatasetTarget>(options.targets ?? ["airport", "airline"]);
  const ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
  const fetchImpl = options.fetch ?? globalThis.fetch;

  let remoteAirports: Map<string, string> | null = null;
  let remoteAirlines: Map<string, string> | null = null;
  let syncedAt: number | null = null;
  let inflight: Promise<SyncResult> | null = null;

  async function fetchJson(url: string): Promise<unknown> {
    if (typeof fetchImpl !== "function") {
      throw new Error("No fetch implementation available for aviation-names/updater.");
    }
    const response = await fetchImpl(url);
    if (!response.ok) {
      throw new Error(`Failed to fetch ${url}: ${response.status} ${response.statusText}`);
    }
    return response.json();
  }

  async function runSync(): Promise<SyncResult> {
    try {
      const [airportsData, airlinesData] = await Promise.all([
        targets.has("airport") ? fetchJson(airportsUrl) : Promise.resolve(null),
        targets.has("airline") ? fetchJson(airlinesUrl) : Promise.resolve(null),
      ]);

      if (airportsData !== null) {
        remoteAirports = parseDatasetMap(airportsData, 3, "airports");
      }
      if (airlinesData !== null) {
        remoteAirlines = parseDatasetMap(airlinesData, 2, "airlines");
      }
      syncedAt = Date.now();

      return {
        updated: true,
        airportsCount: remoteAirports?.size ?? 0,
        airlinesCount: remoteAirlines?.size ?? 0,
        syncedAt,
      };
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      return {
        updated: false,
        airportsCount: remoteAirports?.size ?? 0,
        airlinesCount: remoteAirlines?.size ?? 0,
        syncedAt,
        error,
      };
    }
  }

  return {
    airport(code: string): string | null {
      return lookupFrom(remoteAirports, bundledAirport, 3, code);
    },

    airline(code: string): string | null {
      return lookupFrom(remoteAirlines, bundledAirline, 2, code);
    },

    async sync(syncOptions: SyncOptions = {}): Promise<SyncResult> {
      const force = syncOptions.force ?? false;
      if (!force && syncedAt !== null && Date.now() - syncedAt < ttlMs) {
        return {
          updated: false,
          airportsCount: remoteAirports?.size ?? 0,
          airlinesCount: remoteAirlines?.size ?? 0,
          syncedAt,
        };
      }

      if (inflight !== null) {
        return inflight;
      }

      inflight = runSync().finally(() => {
        inflight = null;
      });
      return inflight;
    },

    async checkForUpdate(): Promise<UpdateCheckResult> {
      try {
        const manifest = (await fetchJson(manifestUrl)) as { version?: unknown };
        const latestVersion = typeof manifest?.version === "string" ? manifest.version.trim() : null;
        return {
          currentVersion: pkg.version,
          latestVersion,
          updateAvailable: latestVersion !== null && latestVersion !== pkg.version,
        };
      } catch {
        return {
          currentVersion: pkg.version,
          latestVersion: null,
          updateAvailable: false,
        };
      }
    },

    clear(): void {
      remoteAirports = null;
      remoteAirlines = null;
      syncedAt = null;
    },
  };
}
