import { mkdir, readFile, writeFile } from "node:fs/promises";
import { SETTINGS_PATH } from "./paths.js";

export type AutoSwapStrategy = "lowest-utilization" | "round-robin" | "priority";

export interface AutoSwapSettings {
  enabled: boolean;
  threshold: number;
  strategy: AutoSwapStrategy;
  priority?: string[];
  lastUsed?: string;
}

export interface ChSettings {
  remindersEnabled: boolean;
  autoSwap?: AutoSwapSettings;
}

const DEFAULT_AUTO_SWAP: AutoSwapSettings = {
  enabled: false,
  threshold: 95,
  strategy: "lowest-utilization",
};

const DEFAULT_SETTINGS: ChSettings = {
  remindersEnabled: true,
};

export function defaultAutoSwapSettings(): AutoSwapSettings {
  return { ...DEFAULT_AUTO_SWAP };
}

export async function readSettings(): Promise<ChSettings> {
  try {
    const raw = await readFile(SETTINGS_PATH, "utf8");
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function writeSettings(settings: ChSettings): Promise<void> {
  await mkdir(SETTINGS_PATH.replace("/settings.json", ""), { recursive: true, mode: 0o700 });
  await writeFile(SETTINGS_PATH, `${JSON.stringify(settings, null, 2)}\n`, { mode: 0o600 });
}

export async function areRemindersEnabled(): Promise<boolean> {
  const settings = await readSettings();
  return settings.remindersEnabled;
}

export async function setRemindersEnabled(enabled: boolean): Promise<void> {
  const settings = await readSettings();
  settings.remindersEnabled = enabled;
  await writeSettings(settings);
}

export async function getAutoSwapSettings(): Promise<AutoSwapSettings> {
  const settings = await readSettings();
  const stored = settings.autoSwap ?? {};
  const { enabled, threshold, strategy, priority, lastUsed } = stored as AutoSwapSettings & {
    hooks?: boolean;
    cliPassthrough?: boolean;
    skipCommands?: string[];
  };
  return {
    ...defaultAutoSwapSettings(),
    enabled: enabled ?? false,
    threshold: threshold ?? DEFAULT_AUTO_SWAP.threshold,
    strategy: strategy ?? DEFAULT_AUTO_SWAP.strategy,
    priority,
    lastUsed,
  };
}

async function setAutoSwapSettings(autoSwap: AutoSwapSettings): Promise<void> {
  const settings = await readSettings();
  settings.autoSwap = autoSwap;
  await writeSettings(settings);
}

export async function updateAutoSwapSettings(
  patch: Partial<AutoSwapSettings>,
): Promise<AutoSwapSettings> {
  const current = await getAutoSwapSettings();
  const next = { ...current, ...patch };
  await setAutoSwapSettings(next);
  return next;
}
