import { execa } from "execa";
import pc from "picocolors";
import type { Command } from "commander";
import { version } from "../version.js";
import {
  PACKAGE_NAME,
  isNewer,
  latestVersion,
} from "../engine/update-check.js";
import * as ui from "../engine/ui.js";

/**
 * `jinn-web update` — the other half of the update notice.
 *
 * A notice that only tells you you're behind leaves you to remember the install
 * incantation; the Flutter CLI pairs its notice with a one-word command, which
 * is the part that makes people actually upgrade.
 *
 * This always hits the registry rather than the day-old cache: someone typing
 * `update` is asking a direct question and deserves a current answer.
 */
export function registerUpdate(program: Command): void {
  program
    .command("update")
    .description("Update jinn-web to the latest published version.")
    .action(async () => {
      ui.intro("jinn-web update");

      const latest = await ui.step("Checking for updates", async () =>
        latestVersion({ force: true }),
      );

      if (!latest) {
        ui.fail(
          "Couldn't reach the npm registry.\n" +
            `Check your connection, or update manually:\n` +
            `  npm install -g ${PACKAGE_NAME}@latest`,
        );
      }

      if (!isNewer(latest, version)) {
        ui.outro(
          pc.green(`Already on the latest version (${version}).`),
        );
        return;
      }

      await ui.step(`Updating to ${latest}`, async () => {
        // `npm install -g` is how the README says to install it, so it's how we
        // update it. A global npm install is also the one form that works
        // regardless of which package manager the user's PROJECTS use.
        await execa("npm", ["install", "-g", `${PACKAGE_NAME}@${latest}`]);
      }).catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        ui.fail(
          `Update failed: ${message}\n` +
            `If this is a permissions error, either re-run with elevated rights or\n` +
            `install without sudo: https://docs.npmjs.com/resolving-eacces-permissions-errors`,
        );
      });

      ui.outro(
        `${pc.green("✓")} Updated ${pc.dim(version)} → ${pc.cyan(latest)}`,
      );
    });
}

/**
 * The passive notice, printed after a command has already done its work.
 *
 * Written straight to stderr rather than through `ui`: by this point the
 * command has printed its own outro, and clack would draw a second framed
 * block that reads like part of the result. stderr also keeps it out of
 * anything piping our stdout.
 */
export function printUpdateNotice(current: string, latest: string): void {
  process.stderr.write(
    "\n" +
      `${pc.yellow("Update available!")} ${pc.dim(current)} → ${pc.cyan(latest)}\n` +
      `Run ${pc.cyan("jinn-web update")} to update\n`,
  );
}
