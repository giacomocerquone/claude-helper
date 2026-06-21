import {
  accountAutoOff,
  accountAutoOn,
  accountAutoInstallHooks,
  accountAutoStatus,
  accountAutoUninstallHooks,
  accountNext,
} from "../lib/auto-swap.js";
import type { AutoSwapStrategy } from "../lib/settings.js";

function parseThreshold(value: string | undefined): number | undefined {
  if (value == null) return undefined;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 1 || n > 100) {
    console.error("Threshold must be a number between 1 and 100.");
    process.exit(1);
  }
  return n;
}

function parseStrategy(value: string | undefined): AutoSwapStrategy | undefined {
  if (value == null) return undefined;
  const strategies: AutoSwapStrategy[] = ["lowest-utilization", "round-robin", "priority"];
  if (!strategies.includes(value as AutoSwapStrategy)) {
    console.error(`Strategy must be one of: ${strategies.join(", ")}`);
    process.exit(1);
  }
  return value as AutoSwapStrategy;
}

function parsePriority(value: string | undefined): string[] | undefined {
  if (value == null) return undefined;
  const names = value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (names.length === 0) {
    console.error("Priority must list at least one account name.");
    process.exit(1);
  }
  return names;
}

export async function accountAutoOnCommand(options: {
  threshold?: string;
  strategy?: string;
  priority?: string;
  noHooks?: boolean;
}): Promise<void> {
  await accountAutoOn({
    threshold: parseThreshold(options.threshold),
    strategy: parseStrategy(options.strategy),
    priority: parsePriority(options.priority),
    installHooks: options.noHooks ? false : undefined,
  });
}

export async function accountAutoOffCommand(): Promise<void> {
  await accountAutoOff();
}

export async function accountAutoStatusCommand(): Promise<void> {
  await accountAutoStatus();
}

export async function accountAutoInstallHooksCommand(): Promise<void> {
  await accountAutoInstallHooks();
}

export async function accountAutoUninstallHooksCommand(): Promise<void> {
  await accountAutoUninstallHooks();
}

export async function accountNextCommand(options: { dryRun?: boolean }): Promise<void> {
  await accountNext(options);
}
