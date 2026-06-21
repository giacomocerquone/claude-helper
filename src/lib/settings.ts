import { mkdir, readFile, writeFile } from "node:fs/promises";
import { SETTINGS_PATH } from "./paths.js";

export interface ChSettings {
  remindersEnabled: boolean;
}

const DEFAULT_SETTINGS: ChSettings = {
  remindersEnabled: true,
};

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
