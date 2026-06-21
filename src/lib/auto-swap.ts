import { readFile, writeFile } from "node:fs/promises";
import {
  getActiveAccountName,
  listAccountNames,
  readAccountCredentials,
  readAccountMeta,
  swapAccount,
} from "./accounts.js";
import { readKeychainCredentials } from "./keychain.js";
import { resolveChBinaryForHooks } from "./ch-binary.js";
import {
  areAutoSwapHooksInstalled,
  CH_HOOK_MARKER,
  installAutoSwapHooks,
  uninstallAutoSwapHooks,
} from "./hooks.js";
import { rescheduleRemindersIfEnabled } from "./notify.js";
import { AUTO_SWAP_CACHE_PATH } from "./paths.js";
import { isCredentialsTokenValid } from "./relogin.js";
import {
  getAutoSwapSettings,
  updateAutoSwapSettings,
  type AutoSwapSettings,
  type AutoSwapStrategy,
} from "./settings.js";
import {
  fetchUsage,
  formatUsageWindow,
  UsageApiError,
  type UsageResponse,
  type UsageWindow,
} from "./usage-api.js";

const CACHE_TTL_MS = 60_000;

export type AutoSwapCheckResult = "ok" | "swapped" | "all-exhausted" | "skipped";

interface AccountUsageEntry {
  name: string;
  usage: UsageResponse | null;
  skipReason?: string;
}

interface UsageCache {
  fetchedAt: string;
  accounts: Record<string, UsageResponse | { error: string }>;
}

function isWindowExhausted(window: UsageWindow, threshold: number): boolean {
  return window.utilization != null && window.utilization >= threshold;
}

function accountHasCapacity(usage: UsageResponse, threshold: number): boolean {
  return (
    !isWindowExhausted(usage.five_hour, threshold) &&
    !isWindowExhausted(usage.seven_day, threshold)
  );
}

function maxUtilization(usage: UsageResponse): number {
  const five = usage.five_hour.utilization ?? 0;
  const seven = usage.seven_day.utilization ?? 0;
  return Math.max(five, seven);
}

async function readUsageCache(): Promise<UsageCache | null> {
  try {
    const raw = await readFile(AUTO_SWAP_CACHE_PATH, "utf8");
    return JSON.parse(raw) as UsageCache;
  } catch {
    return null;
  }
}

async function writeUsageCache(accounts: Record<string, UsageResponse | { error: string }>): Promise<void> {
  const cache: UsageCache = {
    fetchedAt: new Date().toISOString(),
    accounts,
  };
  await writeFile(AUTO_SWAP_CACHE_PATH, `${JSON.stringify(cache, null, 2)}\n`, { mode: 0o600 });
}

function cacheIsFresh(cache: UsageCache): boolean {
  const age = Date.now() - new Date(cache.fetchedAt).getTime();
  return age >= 0 && age < CACHE_TTL_MS;
}

async function fetchAccountUsage(name: string): Promise<AccountUsageEntry> {
  const credentials = await readAccountCredentials(name);
  if (!credentials) {
    return { name, usage: null, skipReason: "missing credentials" };
  }
  if (!isCredentialsTokenValid(credentials)) {
    return { name, usage: null, skipReason: "token expired" };
  }

  try {
    const usage = await fetchUsage(credentials);
    return { name, usage };
  } catch (err) {
    if (err instanceof UsageApiError) {
      if (err.status === 401 || err.status === 403) {
        return { name, usage: null, skipReason: "token rejected" };
      }
      if (err.status === 429) {
        return { name, usage: null, skipReason: "rate limited" };
      }
    }
    throw err;
  }
}

async function collectAccountUsage(names: string[]): Promise<AccountUsageEntry[]> {
  const cache = await readUsageCache();
  const results: AccountUsageEntry[] = [];
  const cacheUpdates: Record<string, UsageResponse | { error: string }> = cache?.accounts ?? {};
  let usedCache = Boolean(cache && cacheIsFresh(cache));

  for (const name of names) {
    if (usedCache && cache!.accounts[name]) {
      const cached = cache!.accounts[name]!;
      if ("error" in cached) {
        results.push({ name, usage: null, skipReason: cached.error });
      } else {
        results.push({ name, usage: cached });
      }
      continue;
    }

    usedCache = false;
    const entry = await fetchAccountUsage(name);
    results.push(entry);
    if (entry.usage) {
      cacheUpdates[name] = entry.usage;
    } else if (entry.skipReason) {
      cacheUpdates[name] = { error: entry.skipReason };
    }
  }

  if (!usedCache && Object.keys(cacheUpdates).length > 0) {
    await writeUsageCache(cacheUpdates);
  }

  return results;
}

async function fetchActiveUsage(
  activeName: string | null,
  threshold: number,
): Promise<{ usage: UsageResponse | null; exhausted: boolean; skipReason?: string }> {
  const credentials =
    activeName != null ? await readAccountCredentials(activeName) : await readKeychainCredentials();

  if (!credentials) {
    return { usage: null, exhausted: false, skipReason: "no credentials" };
  }
  if (!isCredentialsTokenValid(credentials)) {
    return { usage: null, exhausted: true, skipReason: "token expired" };
  }

  try {
    const usage = await fetchUsage(credentials);
    return {
      usage,
      exhausted: !accountHasCapacity(usage, threshold),
    };
  } catch (err) {
    if (err instanceof UsageApiError) {
      if (err.status === 401 || err.status === 403) {
        return { usage: null, exhausted: true, skipReason: "token rejected" };
      }
      if (err.status === 429) {
        return { usage: null, exhausted: false, skipReason: "rate limited" };
      }
    }
    throw err;
  }
}

function pickBestAccount(
  entries: AccountUsageEntry[],
  config: AutoSwapSettings,
  options: { exclude?: string },
): string | null {
  const eligible = entries.filter(
    (entry) =>
      entry.usage != null &&
      accountHasCapacity(entry.usage, config.threshold) &&
      entry.name !== options.exclude,
  );
  if (eligible.length === 0) return null;

  if (config.strategy === "priority" && config.priority?.length) {
    for (const name of config.priority) {
      if (eligible.some((entry) => entry.name === name)) return name;
    }
  }

  if (config.strategy === "round-robin" && config.lastUsed) {
    const idx = eligible.findIndex((entry) => entry.name === config.lastUsed);
    if (idx >= 0) {
      return eligible[(idx + 1) % eligible.length]!.name;
    }
  }

  return eligible.sort((a, b) => maxUtilization(a.usage!) - maxUtilization(b.usage!))[0]!.name;
}

async function performSwap(name: string): Promise<void> {
  await swapAccount(name);
  await updateAutoSwapSettings({ lastUsed: name });
  await rescheduleRemindersIfEnabled();
}

async function printAllExhausted(entries: AccountUsageEntry[]): Promise<void> {
  console.error("All saved accounts are at or above the usage threshold.");
  for (const entry of entries) {
    const meta = await readAccountMeta(entry.name);
    const header = `${entry.name}: ${meta?.email ?? "?"}`;
    if (!entry.usage) {
      console.error(`  ${header} — ${entry.skipReason ?? "unavailable"}`);
      continue;
    }
    console.error(`  ${header}`);
    console.error(`    ${formatUsageWindow("5-hour", entry.usage.five_hour)}`);
    console.error(`    ${formatUsageWindow("7-day", entry.usage.seven_day)}`);
  }
}

async function runAutoSwapCheck(): Promise<AutoSwapCheckResult> {
  const config = await getAutoSwapSettings();
  if (!config.enabled) return "skipped";

  const names = await listAccountNames();
  if (names.length < 2) return "skipped";

  const active = await getActiveAccountName();
  const activeState = await fetchActiveUsage(active, config.threshold);

  if (activeState.skipReason === "rate limited") return "skipped";
  if (activeState.usage && !activeState.exhausted) return "ok";

  const entries = await collectAccountUsage(names);
  let target = pickBestAccount(entries, config, { exclude: active ?? undefined });

  if (!target && activeState.exhausted) {
    target = pickBestAccount(entries, config, {});
  }

  if (!target) {
    await printAllExhausted(entries);
    return "all-exhausted";
  }

  if (target === active) return "ok";

  await performSwap(target);
  return "swapped";
}

export async function runHookAutoSwap(): Promise<AutoSwapCheckResult> {
  const result = await runAutoSwapCheck();
  if (result === "swapped") {
    const active = await getActiveAccountName();
    const meta = active ? await readAccountMeta(active) : null;
    console.error(`[ch] Auto-swapped to "${active}" (${meta?.email ?? "?"}).`);
  }
  return result;
}

export async function accountNext(options: { dryRun?: boolean } = {}): Promise<void> {
  const config = await getAutoSwapSettings();
  const names = await listAccountNames();
  if (names.length === 0) {
    console.error("No saved accounts. Run: ch account save <name>");
    process.exit(1);
  }

  const active = await getActiveAccountName();
  const entries = await collectAccountUsage(names);
  const target = pickBestAccount(entries, config, {});

  if (!target) {
    await printAllExhausted(entries);
    process.exit(1);
  }

  if (target === active) {
    const meta = await readAccountMeta(target);
    console.log(`Already on best account "${target}" (${meta?.email ?? "?"}).`);
    const usage = entries.find((e) => e.name === target)?.usage;
    if (usage) {
      console.log(`  ${formatUsageWindow("5-hour", usage.five_hour)}`);
      console.log(`  ${formatUsageWindow("7-day", usage.seven_day)}`);
    }
    return;
  }

  const meta = await readAccountMeta(target);
  if (options.dryRun) {
    console.log(`Would swap to "${target}" (${meta?.email ?? "?"}).`);
    const usage = entries.find((e) => e.name === target)?.usage;
    if (usage) {
      console.log(`  ${formatUsageWindow("5-hour", usage.five_hour)}`);
      console.log(`  ${formatUsageWindow("7-day", usage.seven_day)}`);
    }
    return;
  }

  await performSwap(target);
  console.log(`Swapped to "${target}" (${meta?.email ?? "?"}).`);
}

export async function accountAutoOn(options: {
  threshold?: number;
  strategy?: AutoSwapStrategy;
  priority?: string[];
  installHooks?: boolean;
}): Promise<void> {
  const installHooks = options.installHooks !== false;

  const patch: Partial<AutoSwapSettings> = { enabled: true };
  if (options.threshold != null) patch.threshold = options.threshold;
  if (options.strategy) patch.strategy = options.strategy;
  if (options.priority) patch.priority = options.priority;

  const config = await updateAutoSwapSettings(patch);

  if (installHooks) {
    const chBinary = await resolveChBinaryForHooks();
    await installAutoSwapHooks(chBinary);
  }

  console.log("Auto-swap enabled.");
  console.log(`  Threshold: ${config.threshold}%`);
  console.log(`  Strategy: ${config.strategy}`);
  if (config.strategy === "priority" && config.priority?.length) {
    console.log(`  Priority: ${config.priority.join(", ")}`);
  }
  console.log(`  Claude Code hooks: ${installHooks ? "installed" : "not installed"}`);
  if (installHooks) {
    console.log("\nHooks run on SessionStart and UserPromptSubmit (VS Code extension and CLI).");
  }
}

export async function accountAutoOff(): Promise<void> {
  await updateAutoSwapSettings({ enabled: false });
  await uninstallAutoSwapHooks();
  console.log("Auto-swap disabled and Claude Code hooks removed.");
}

export async function accountAutoStatus(): Promise<void> {
  const config = await getAutoSwapSettings();
  const hooksInstalled = await areAutoSwapHooksInstalled();

  console.log(`Auto-swap: ${config.enabled ? "on" : "off"}`);
  console.log(`  Claude Code hooks: ${hooksInstalled ? "installed" : "not installed"}`);

  if (!config.enabled) {
    if (hooksInstalled) {
      console.log("  Warning: hooks are installed but auto-swap is off. Run: ch account auto off");
    }
    return;
  }

  console.log(`  Threshold: ${config.threshold}%`);
  console.log(`  Strategy: ${config.strategy}`);
  if (config.strategy === "priority" && config.priority?.length) {
    console.log(`  Priority: ${config.priority.join(", ")}`);
  }
  if (config.strategy === "round-robin" && config.lastUsed) {
    console.log(`  Last used: ${config.lastUsed}`);
  }
  if (!hooksInstalled) {
    console.log("  Run: ch account auto install-hooks");
  }
}

export async function accountAutoInstallHooks(): Promise<void> {
  const chBinary = await resolveChBinaryForHooks();
  await installAutoSwapHooks(chBinary);
  console.log(`Installed Claude Code hooks (${chBinary} ${CH_HOOK_MARKER}).`);
}

export async function accountAutoUninstallHooks(): Promise<void> {
  await uninstallAutoSwapHooks();
  console.log("Removed Claude Code auto-swap hooks.");
}
