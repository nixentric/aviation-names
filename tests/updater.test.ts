import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  DEFAULT_AIRLINES_URL,
  DEFAULT_AIRPORTS_URL,
  DEFAULT_MANIFEST_URL,
  createUpdater,
} from "../src/updater.ts";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("createUpdater()", () => {
  it("exports the expected default jsDelivr URLs", () => {
    assert.equal(
      DEFAULT_AIRPORTS_URL,
      "https://cdn.jsdelivr.net/gh/nixentric/aviation-names@main/generated/airports.json",
    );
    assert.equal(
      DEFAULT_AIRLINES_URL,
      "https://cdn.jsdelivr.net/gh/nixentric/aviation-names@main/generated/airlines.json",
    );
    assert.equal(
      DEFAULT_MANIFEST_URL,
      "https://cdn.jsdelivr.net/npm/aviation-names@latest/package.json",
    );
  });

  it("falls back to bundled offline data before sync()", () => {
    const updater = createUpdater();
    assert.equal(updater.airport("CGK"), "Soekarno-Hatta International Airport");
    assert.equal(updater.airline("GA"), "Garuda Indonesia");
    assert.equal(updater.airport("  cgk "), "Soekarno-Hatta International Airport");
    assert.equal(updater.airline("invalid"), null);
  });

  it("updates lookups after sync() and respects TTL unless force: true", async () => {
    let calls = 0;
    const mockFetch: typeof fetch = async (input) => {
      calls += 1;
      const url = String(input);
      if (url.includes("airports.json")) {
        return jsonResponse({ ZZZ: "Test Future Airport" });
      }
      if (url.includes("airlines.json")) {
        return jsonResponse({ Z9: "Future Air" });
      }
      return jsonResponse({}, 404);
    };

    const updater = createUpdater({ fetch: mockFetch, ttlMs: 60_000 });

    const first = await updater.sync();
    assert.equal(first.updated, true);
    assert.equal(first.airportsCount, 1);
    assert.equal(first.airlinesCount, 1);
    assert.equal(first.error, undefined);
    assert.equal(calls, 2);

    assert.equal(updater.airport("ZZZ"), "Test Future Airport");
    assert.equal(updater.airline("Z9"), "Future Air");

    // Second sync within TTL does not hit the network.
    const cached = await updater.sync();
    assert.equal(cached.updated, false);
    assert.equal(calls, 2);

    // Force sync bypasses TTL.
    const forced = await updater.sync({ force: true });
    assert.equal(forced.updated, true);
    assert.equal(calls, 4);
  });

  it("deduplicates concurrent sync() calls", async () => {
    let calls = 0;
    const mockFetch: typeof fetch = async (input) => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 15));
      const url = String(input);
      if (url.includes("airports.json")) return jsonResponse({ AAA: "Alpha Airport" });
      return jsonResponse({ AA: "Alpha Air" });
    };

    const updater = createUpdater({ fetch: mockFetch });
    const [a, b] = await Promise.all([updater.sync(), updater.sync()]);
    assert.equal(calls, 2);
    assert.equal(a.updated, true);
    assert.equal(b.updated, true);
  });

  it("keeps bundled fallback when network or payload fails", async () => {
    const failingFetch: typeof fetch = async () => {
      throw new Error("offline");
    };

    const updater = createUpdater({ fetch: failingFetch });
    const res = await updater.sync();
    assert.equal(res.updated, false);
    assert.ok(res.error instanceof Error);
    assert.equal(updater.airport("CGK"), "Soekarno-Hatta International Airport");
    assert.equal(updater.airline("GA"), "Garuda Indonesia");
  });

  it("supports syncing a single target dataset", async () => {
    const requested: string[] = [];
    const mockFetch: typeof fetch = async (input) => {
      requested.push(String(input));
      return jsonResponse({ Z9: "Only Airline" });
    };

    const updater = createUpdater({ fetch: mockFetch, targets: ["airline"] });
    const res = await updater.sync();
    assert.equal(res.updated, true);
    assert.equal(res.airlinesCount, 1);
    assert.equal(res.airportsCount, 0);
    assert.equal(requested.length, 1);
    assert.ok(requested[0]?.includes("airlines.json"));
    assert.equal(updater.airline("Z9"), "Only Airline");
    assert.equal(updater.airport("CGK"), "Soekarno-Hatta International Airport");
  });

  it("checks for newer package versions and clears synced state", async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("package.json")) {
        return jsonResponse({ version: "9.9.9" });
      }
      if (url.includes("airports.json")) {
        return jsonResponse({ ZZZ: "Temp Airport" });
      }
      return jsonResponse({ Z9: "Temp Air" });
    };

    const updater = createUpdater({ fetch: mockFetch });
    const check = await updater.checkForUpdate();
    assert.equal(check.latestVersion, "9.9.9");
    assert.equal(check.updateAvailable, true);

    await updater.sync();
    assert.equal(updater.airport("ZZZ"), "Temp Airport");
    updater.clear();
    assert.equal(updater.airport("ZZZ"), null);
    assert.equal(updater.airport("CGK"), "Soekarno-Hatta International Airport");
  });
});
