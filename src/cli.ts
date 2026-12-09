import { Command } from "commander";
import pc from "picocolors";
import { registerCreate } from "./commands/create.js";
import { registerDoctor } from "./commands/doctor.js";
import { registerGuardrails } from "./commands/guardrails.js";
import { registerDomain } from "./commands/domain.js";
import { registerMisc } from "./commands/misc.js";
import { registerRole } from "./commands/role.js";
import { printUpdateNotice, registerUpdate } from "./commands/update.js";
import { checkForUpdate } from "./engine/update-check.js";
import { offerUpdateBeforeCreate } from "./engine/update-gate.js";
import { version } from "./version.js";

/**
 * Entry point.
 *
 * Commands stay thin — parse, prompt for anything missing, validate, then hand
 * off to a generator. All the logic lives in `generators/` and `engine/`, which
 * is what makes it unit-testable without spawning a CLI.
 */
const program = new Command("jinn-web")
  .description(
    "Scaffold and grow production-ready Next.js apps with the Codeable architecture.",
  )
  .version(version, "-v, --version")
  .showHelpAfterError();

registerCreate(program);
registerDomain(program);
registerRole(program);
registerMisc(program);
registerDoctor(program);
registerGuardrails(program);
registerUpdate(program);

/**
 * The update notice runs AFTER the command, so a slow registry can never delay
 * the work the user actually asked for — and it's skipped for `update` itself,
 * which does its own, fresher check.
 *
 * Commands that call `process.exit()` (`doctor` with issues, anything that
 * fails) bypass this by design: the last thing someone reading an error needs
 * is an unrelated version nag under it. They'll see it on their next clean run.
 */
async function main(): Promise<void> {
  // `create` is the exception: it asks BEFORE running, because an old CLI
  // scaffolds an old template. See engine/update-gate.ts.
  if (process.argv[2] === "create") {
    if (await offerUpdateBeforeCreate(process.argv)) return;
    await program.parseAsync(process.argv);
    return;
  }

  await program.parseAsync(process.argv);

  if (process.argv[2] === "update") return;

  const update = await checkForUpdate();
  if (update) printUpdateNotice(update.current, update.latest);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${pc.red("✖")} ${message}\n`);
  process.exit(3);
});
