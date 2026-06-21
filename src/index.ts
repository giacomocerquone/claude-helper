#!/usr/bin/env node

import { Command } from "commander";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { passthroughToClaude } from "./lib/claude.js";
import { displayNotification } from "./lib/notify.js";
import {
  accountCurrent,
  accountList,
  accountLogin,
  accountRemove,
  accountSave,
  accountSwap,
} from "./commands/account.js";
import { remindOff, remindOn, remindStatus } from "./commands/remind.js";
import { usageCommand } from "./commands/usage.js";
import { runHookAutoSwap } from "./lib/auto-swap.js";
import { ensureValidToken } from "./lib/relogin.js";
import {
  accountAutoInstallHooksCommand,
  accountAutoOffCommand,
  accountAutoOnCommand,
  accountAutoStatusCommand,
  accountAutoUninstallHooksCommand,
  accountNextCommand,
} from "./commands/account-auto.js";

const CH_ROOT_COMMANDS = new Set([
  "account",
  "usage",
  "reminder",
  "_notify-internal",
]);

function readVersion(): string {
  try {
    const pkgPath = join(dirname(fileURLToPath(import.meta.url)), "..", "package.json");
    const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as { version?: string };
    return pkg.version ?? "0.0.0";
  } catch {
    return "0.0.0";
  }
}

function isChCommand(argv: string[]): boolean {
  return argv.length > 0 && CH_ROOT_COMMANDS.has(argv[0]!);
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);

  if (argv[0] === "_notify-internal") {
    const titleIdx = argv.indexOf("--title");
    const messageIdx = argv.indexOf("--message");
    const title = titleIdx >= 0 ? argv[titleIdx + 1] : "Claude Helper";
    const message = messageIdx >= 0 ? argv[messageIdx + 1] : "Claude usage window reset";
    if (message) await displayNotification(title ?? "Claude Helper", message);
    return;
  }

  if (argv[0] === "_hook-auto-swap") {
    const result = await runHookAutoSwap();
    if (result === "all-exhausted") {
      console.error("All saved Claude accounts are at usage limits. Run: ch usage");
      process.exit(2);
    }
    return;
  }

  if (argv.includes("--version") || argv.includes("-V")) {
    console.log(readVersion());
    return;
  }

  if (argv.includes("--help") || argv.includes("-h")) {
    if (!isChCommand(argv)) {
      const code = await passthroughToClaude(argv);
      process.exit(code);
    }
  }

  if (!isChCommand(argv)) {
    const code = await passthroughToClaude(argv);
    process.exit(code);
  }

  const program = new Command();

  program
    .name("ch")
    .description("Claude CLI helper — account swap, usage, reminders")
    .version(readVersion());

  const account = program.command("account").description("Manage Claude OAuth profiles");

  account.command("list").description("List saved accounts").action(async () => {
    await accountList();
  });

  account.command("current").description("Show active account").action(async () => {
    await accountCurrent();
  });

  account
    .command("save <name>")
    .description("Save current credentials as a named profile")
    .action(async (name: string) => {
      const ok = await ensureValidToken({ accountName: name, context: "save account" });
      if (!ok) process.exit(1);
      await accountSave(name);
    });

  account
    .command("swap <name>")
    .description("Switch to a saved profile")
    .action(async (name: string) => {
      await accountSwap(name);
    });

  account
    .command("remove <name>")
    .description("Delete a saved profile")
    .action(async (name: string) => {
      await accountRemove(name);
    });

  account
    .command("login <name>")
    .description("Login via claude and save as a named profile")
    .action(async (name: string) => {
      await accountLogin(name);
    });

  const autoSwap = account
    .command("auto")
    .description("Automatic account switching when usage limits are hit");

  autoSwap
    .command("on")
    .description("Enable auto-swap and install Claude Code hooks")
    .option("--threshold <percent>", "Utilization threshold (1-100)")
    .option(
      "--strategy <name>",
      "Account selection: lowest-utilization, round-robin, or priority",
    )
    .option("--priority <names>", "Comma-separated account names (for priority strategy)")
    .option("--no-hooks", "Enable settings only; do not install Claude Code hooks")
    .action(async (opts: {
      threshold?: string;
      strategy?: string;
      priority?: string;
      noHooks?: boolean;
    }) => {
      await accountAutoOnCommand(opts);
    });

  autoSwap
    .command("off")
    .description("Disable auto-swap and remove Claude Code hooks")
    .action(async () => {
      await accountAutoOffCommand();
    });

  autoSwap
    .command("install-hooks")
    .description("Install or repair Claude Code SessionStart/UserPromptSubmit hooks")
    .action(async () => {
      await accountAutoInstallHooksCommand();
    });

  autoSwap
    .command("uninstall-hooks")
    .description("Remove Claude Code auto-swap hooks")
    .action(async () => {
      await accountAutoUninstallHooksCommand();
    });

  autoSwap
    .command("status")
    .description("Show auto-swap settings")
    .action(async () => {
      await accountAutoStatusCommand();
    });

  account
    .command("next")
    .description("Switch to the saved account with the most usage capacity")
    .option("--dry-run", "Show which account would be selected without swapping")
    .action(async (opts: { dryRun?: boolean }) => {
      await accountNextCommand(opts);
    });

  program
    .command("usage")
    .description("Show Claude usage limits for all saved accounts")
    .option("--json", "Output raw JSON")
    .action(async (opts: { json?: boolean }) => {
      await usageCommand(opts);
    });

  const reminder = program
    .command("reminder")
    .description("Manage macOS usage-window reminders");

  reminder
    .command("on")
    .description("Enable reminders for all accounts (5h + 7d windows)")
    .action(async () => {
      await remindOn();
    });

  reminder
    .command("off")
    .description("Disable reminders and remove scheduled notifications")
    .action(async () => {
      await remindOff();
    });

  reminder
    .command("status")
    .description("Show whether reminders are enabled")
    .action(async () => {
      await remindStatus();
    });

  await program.parseAsync(process.argv);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
