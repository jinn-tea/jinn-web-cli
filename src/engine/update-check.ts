import fs from "fs-extra";
import os from "node:os";
import path from "node:path";
import { version } from "../version.js";

/**
 * "There's a newer jinn-web" — the notice, and the cache that keeps it cheap.
 *
 * The Flutter CLI does this with `pub_updater`, awaiting a network round-trip
 * after EVERY command. That's the right idea with the wrong cost: it puts the
 * registry on the critical path of `component`, taxes people who are offline,
 * and floods CI logs with a notice nobody can act on.
 *
 * So the same notice, with four differences:
 *  1. CACHED for a day — the common run does no network at all.
 *  2. SILENT in CI, in pipes, and under NO_UPDATE_NOTIFIER. A notice you can't
 *     act on is just noise in a log somebody else has to read.
 *  3. Compared as SEMVER, not `!=`. A dev build ahead of the registry must not
 *     be told to "update" to something older than what it's running.
 *  4. Never throws and never blocks for long: no registry, no DNS, no network
 *     and a dead socket all end the same way — no notice, exit code unchanged.
 */

export const PACKAGE_NAME = "jinn-web";

/** One day. Long enough to be invisible, short enough to matter for a release. */
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

/** A slow registry must never hold a scaffold hostage. */
const FETCH_TIMEOUT_MS = 1500;

export interface UpdateInfo {
  current: string;
  latest: string;
}

interface CacheEntry {
  latest: string;
  checkedAt: number;
}

function cacheFile(): string {
  return path.join(os.tmpdir(), `${PACKAGE_NAME}-update-check.json`);
}

/**
 * Compare two semver strings. Returns true when `candidate` is strictly newer
 * than `current`.
 *
 * Deliberately narrow: it understands `major.minor.patch` and treats any
 * prerelease suffix as OLDER than the release it precedes (2.4.0-beta.1 <
 * 2.4.0), which is the semver rule that matters here. Anything it can't parse
 * returns false — refusing to nag beats nagging wrongly.
 */
export function isNewer(candidate: string, current: string): boolean {
  const parse = (value: string) => {
    const match = /^(\d+)\.(\d+)\.(\d+)(?:-(.+))?$/.exec(value.trim());
    if (!match) return null;
    return {
      parts: [Number(match[1]), Number(match[2]), Number(match[3])],
      prerelease: match[4],
    };
  };

  const a = parse(candidate);
  const b = parse(current);
  if (!a || !b) return false;

  for (let i = 0; i < 3; i += 1) {
    if (a.parts[i]! > b.parts[i]!) return true;
    if (a.parts[i]! < b.parts[i]!) return false;
  }

  // Same numbers: a release beats a prerelease of itself, nothing else does.
  return b.prerelease !== undefined && a.prerelease === undefined;
}

/**
 * True when a notice would be unwelcome or unactionable.
 *
 * `0.0.0-dev` means the CLI is running from source via tsx, where "update" is
 * meaningless — the source IS the newest version.
 */
export function shouldCheck(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.NO_UPDATE_NOTIFIER) return false;
  if (env.CI) return false;
  if (version === "0.0.0-dev") return false;
  return Boolean(process.stdout.isTTY);
}

async function readCache(): Promise<CacheEntry | null> {
  try {
    const entry = (await fs.readJson(cacheFile())) as CacheEntry;
    if (typeof entry?.latest !== "string") return null;
    if (typeof entry?.checkedAt !== "number") return null;
    return entry;
  } catch {
    return null;
  }
}

async function writeCache(latest: string): Promise<void> {
  try {
    await fs.writeJson(cacheFile(), { latest, checkedAt: Date.now() });
  } catch {
    // A read-only or full tmpdir costs us the cache, not the command.
  }
}

async function fetchLatest(): Promise<string | null> {
  try {
    const response = await fetch(
      `https://registry.npmjs.org/${PACKAGE_NAME}/latest`,
      {
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        // Plain JSON, NOT the abbreviated `application/vnd.npm.install-v1+json`
        // packument type — the registry answers 406 to that on /latest, which
        // silently turns every check into "couldn't reach the registry".
        headers: { accept: "application/json" },
      },
    );
    if (!response.ok) return null;
    const body = (await response.json()) as { version?: unknown };
    return typeof body.version === "string" ? body.version : null;
  } catch {
    return null;
  }
}

/**
 * The latest published version, from cache when it's fresh.
 *
 * Exported so `update` can force a real lookup — being told "already up to
 * date" from a day-old cache would make the command a liar.
 */
export async function latestVersion(
  options: { force?: boolean } = {},
): Promise<string | null> {
  if (!options.force) {
    const cached = await readCache();
    if (cached && Date.now() - cached.checkedAt < CACHE_TTL_MS) {
      return cached.latest;
    }
  }

  const latest = await fetchLatest();
  if (latest) await writeCache(latest);
  return latest;
}

/**
 * `{ current, latest }` when a newer version exists and the user should hear
 * about it — `null` in every other case, including every failure.
 */
export async function checkForUpdate(): Promise<UpdateInfo | null> {
  if (!shouldCheck()) return null;

  const latest = await latestVersion();
  if (!latest || !isNewer(latest, version)) return null;

  return { current: version, latest };
}
