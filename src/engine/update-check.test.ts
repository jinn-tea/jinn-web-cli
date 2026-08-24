import { describe, expect, it } from "vitest";
import { isNewer, shouldCheck } from "./update-check.js";

/**
 * The notice is the one thing here users can't opt out of seeing, so the two
 * questions that decide whether it appears — "is this actually newer?" and
 * "does this person want to hear it?" — are worth pinning down.
 *
 * The Flutter CLI answers the first with `packageVersion != latestVersion`,
 * which is wrong in both directions: it nags a dev build that's AHEAD of the
 * registry, and it can't tell 2.10.0 from 2.9.0.
 */

describe("isNewer", () => {
  it("detects a genuinely newer version", () => {
    expect(isNewer("2.3.0", "2.2.0")).toBe(true);
    expect(isNewer("3.0.0", "2.9.9")).toBe(true);
    expect(isNewer("2.2.1", "2.2.0")).toBe(true);
  });

  it("never nags when already current or ahead", () => {
    expect(isNewer("2.3.0", "2.3.0")).toBe(false);
    expect(isNewer("2.2.0", "2.3.0")).toBe(false);
    // A local build ahead of the registry — the exact case `!=` gets wrong.
    expect(isNewer("2.3.0", "2.4.0")).toBe(false);
  });

  it("compares numerically, not lexically", () => {
    // "2.10.0" < "2.9.0" as strings, which is the classic version-sort bug.
    expect(isNewer("2.10.0", "2.9.0")).toBe(true);
    expect(isNewer("2.9.0", "2.10.0")).toBe(false);
  });

  it("treats a prerelease as older than the release it precedes", () => {
    expect(isNewer("2.4.0", "2.4.0-beta.1")).toBe(true);
    expect(isNewer("2.4.0-beta.1", "2.4.0")).toBe(false);
  });

  it("stays silent on anything it can't parse", () => {
    // Refusing to nag beats nagging wrongly.
    expect(isNewer("latest", "2.2.0")).toBe(false);
    expect(isNewer("2.3", "2.2.0")).toBe(false);
    expect(isNewer("", "2.2.0")).toBe(false);
    expect(isNewer("2.3.0", "not-a-version")).toBe(false);
  });
});

describe("shouldCheck", () => {
  it("stays quiet in CI", () => {
    expect(shouldCheck({ CI: "true" })).toBe(false);
  });

  it("honours the standard opt-out", () => {
    expect(shouldCheck({ NO_UPDATE_NOTIFIER: "1" })).toBe(false);
  });
});
