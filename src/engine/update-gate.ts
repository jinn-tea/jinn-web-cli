import { execa } from "execa";
import path from "node:path";
import pc from "picocolors";
import { version } from "../version.js";
import * as ui from "./ui.js";
import { PACKAGE_NAME, checkForUpdate } from "./update-check.js";

/**
 * "Update before you scaffold" — the one place the notice runs BEFORE a command.
 *
 * Everywhere else the notice waits until the work is done. `create` is the
 * exception: the template ships inside the CLI, so an out-of-date `create`
 * writes an out-of-date project, and a notice printed afterwards arrives one
 * project too late.
 *
 * Same rules as the passive notice — cached for a day, silent in CI, pipes and
 * under NO_UPDATE_NOTIFIER — and it only ever ASKS. Saying no, a failed
 * install, or no registry all fall through to scaffolding with the version
 * already installed; this never stops someone from creating a project.
 *
 * Returns true when the newer version took over the command (the caller must
 * then exit with `process.exitCode`), false to carry on as normal.
 */
export async function offerUpdateBeforeCreate(argv: string[]): Promise<boolean> {
  if (!ui.isInteractive()) return false;

  const update = await checkForUpdate();
  if (!update) return false;

  const proceed = await ui.askConfirm(
    `${PACKAGE_NAME} ${pc.cyan(update.latest)} is available (you have ${pc.dim(update.current)}). ` +
      "Update before creating the project?",
    true,
  );
  if (!proceed) return false;

  try {
    await ui.step(`Updating to ${update.latest}`, async () => {
      await execa("npm", ["install", "-g", `${PACKAGE_NAME}@${update.latest}`]);
    });
  } catch {
    ui.warn(
      `Couldn't update automatically — carrying on with ${version}.\n` +
        `Update later with: npm install -g ${PACKAGE_NAME}@latest`,
    );
    return false;
  }

  // Re-run the same command on the version we just installed. Resolved through
  // `npm root -g` and run with THIS node, not through PATH: PATH may still point
  // at an older copy (npx cache, a second Node install), and that would loop.
  try {
    const { stdout } = await execa("npm", ["root", "-g"]);
    const entry = path.join(stdout.trim(), PACKAGE_NAME, "bin", `${PACKAGE_NAME}.js`);
    const result = await execa(process.execPath, [entry, ...argv.slice(2)], {
      stdio: "inherit",
      reject: false,
      // The new version must not ask the same question again.
      env: { ...process.env, NO_UPDATE_NOTIFIER: "1" },
    });
    process.exitCode = result.exitCode ?? 1;
    return true;
  } catch {
    ui.warn(
      `Updated to ${update.latest}, but couldn't hand over to it — carrying on with ${version}.\n` +
        `Your next run will use ${update.latest}.`,
    );
    return false;
  }
}
