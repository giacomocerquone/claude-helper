import { mkdir, readFile, writeFile } from "node:fs/promises";
import { CLAUDE_SETTINGS_PATH } from "./paths.js";

export const CH_HOOK_MARKER = "_hook-auto-swap";

const HOOK_EVENTS = ["SessionStart", "UserPromptSubmit"] as const;

interface ClaudeHookHandler {
  type: string;
  command?: string;
  timeout?: number;
  [key: string]: unknown;
}

interface ClaudeHookGroup {
  matcher?: string;
  hooks: ClaudeHookHandler[];
}

interface ClaudeSettings {
  hooks?: Partial<Record<(typeof HOOK_EVENTS)[number], ClaudeHookGroup[]>>;
  [key: string]: unknown;
}

function isChAutoSwapHook(handler: ClaudeHookHandler): boolean {
  return handler.type === "command" && (handler.command?.includes(CH_HOOK_MARKER) ?? false);
}

async function readClaudeSettings(): Promise<ClaudeSettings> {
  try {
    const raw = await readFile(CLAUDE_SETTINGS_PATH, "utf8");
    return JSON.parse(raw) as ClaudeSettings;
  } catch {
    return {};
  }
}

async function writeClaudeSettings(settings: ClaudeSettings): Promise<void> {
  await mkdir(CLAUDE_SETTINGS_PATH.replace("/settings.json", ""), { recursive: true, mode: 0o700 });
  await writeFile(CLAUDE_SETTINGS_PATH, `${JSON.stringify(settings, null, 2)}\n`, { mode: 0o600 });
}

function buildHookCommand(chBinary: string): string {
  return `${chBinary} ${CH_HOOK_MARKER}`;
}

export async function installAutoSwapHooks(chBinary: string): Promise<void> {
  const settings = await readClaudeSettings();
  const handler: ClaudeHookHandler = {
    type: "command",
    command: buildHookCommand(chBinary),
    timeout: 30,
  };

  if (!settings.hooks) settings.hooks = {};

  for (const event of HOOK_EVENTS) {
    const groups = settings.hooks[event] ?? [];
    const already = groups.some((group) => group.hooks?.some(isChAutoSwapHook));
    if (already) {
      settings.hooks[event] = groups;
      continue;
    }

    settings.hooks[event] = [...groups, { hooks: [handler] }];
  }

  await writeClaudeSettings(settings);
}

export async function uninstallAutoSwapHooks(): Promise<void> {
  const settings = await readClaudeSettings();
  if (!settings.hooks) return;

  for (const event of HOOK_EVENTS) {
    const groups = settings.hooks[event];
    if (!groups) continue;

    const filtered = groups
      .map((group) => ({
        ...group,
        hooks: group.hooks.filter((handler) => !isChAutoSwapHook(handler)),
      }))
      .filter((group) => group.hooks.length > 0);

    if (filtered.length > 0) {
      settings.hooks[event] = filtered;
    } else {
      delete settings.hooks[event];
    }
  }

  if (Object.keys(settings.hooks).length === 0) {
    delete settings.hooks;
  }

  await writeClaudeSettings(settings);
}

export async function areAutoSwapHooksInstalled(): Promise<boolean> {
  const settings = await readClaudeSettings();
  if (!settings.hooks) return false;

  return HOOK_EVENTS.every((event) =>
    (settings.hooks![event] ?? []).some((group) => group.hooks?.some(isChAutoSwapHook)),
  );
}
