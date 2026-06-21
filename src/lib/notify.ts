import { execFile } from "node:child_process";
import { mkdir, readdir, unlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { listAccountNames, readAccountCredentials, readAccountMeta } from "./accounts.js";
import { LAUNCH_AGENT_PREFIX, LAUNCH_AGENTS_DIR } from "./paths.js";
import { areRemindersEnabled } from "./settings.js";
import { fetchUsage, UsageApiError } from "./usage-api.js";
import { isCredentialsTokenValid } from "./relogin.js";

const execFileAsync = promisify(execFile);

export type ReminderWindow = "five-hour" | "seven-day";

function chBinary(): string {
  if (process.env.CH_BIN) return process.env.CH_BIN;
  return join(dirname(fileURLToPath(import.meta.url)), "..", "index.js");
}

function slugify(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]/g, "-").toLowerCase();
}

function launchAgentLabel(accountName: string, window: ReminderWindow): string {
  return `${LAUNCH_AGENT_PREFIX}.${slugify(accountName)}.${window}`;
}

function launchAgentPath(label: string): string {
  return join(LAUNCH_AGENTS_DIR, `${label}.plist`);
}

function windowLabel(window: ReminderWindow): string {
  return window === "five-hour" ? "5-hour" : "7-day";
}

function notificationMessage(accountName: string, email: string | undefined, window: ReminderWindow): string {
  const who = email ?? accountName;
  return `Claude (${who}): ${windowLabel(window)} usage window has reset`;
}

export async function displayNotification(title: string, message: string): Promise<void> {
  const script = `display notification ${JSON.stringify(message)} with title ${JSON.stringify(title)}`;
  await execFileAsync("osascript", ["-e", script]);
}

interface ScheduleResult {
  account: string;
  window: ReminderWindow;
  scheduledAt?: string;
  skipped?: string;
}

export type { ScheduleResult };

async function accountReminderTargets(accountName: string): Promise<ScheduleResult[]> {
  const credentials = await readAccountCredentials(accountName);
  const windows: ReminderWindow[] = ["five-hour", "seven-day"];

  if (!credentials) {
    return windows.map((window) => ({
      account: accountName,
      window,
      skipped: "missing credentials",
    }));
  }

  if (!isCredentialsTokenValid(credentials)) {
    const skipped = `token expired — run: ch account login ${accountName}`;
    return windows.map((window) => ({ account: accountName, window, skipped }));
  }

  let usage;
  try {
    usage = await fetchUsage(credentials);
  } catch (err) {
    if (err instanceof UsageApiError) {
      if (err.status === 401 || err.status === 403) {
        const skipped = `token rejected — run: ch account login ${accountName}`;
        return windows.map((window) => ({ account: accountName, window, skipped }));
      }
      if (err.status === 429) {
        const skipped = "rate limited — try again in a minute";
        return windows.map((window) => ({ account: accountName, window, skipped }));
      }
    }
    throw err;
  }

  const previewAt = (resetsAt: string): string => {
    const fireAt = new Date(resetsAt);
    if (fireAt.getTime() <= Date.now() + 30_000) return "now (already due)";
    return fireAt.toISOString();
  };

  return [
    {
      account: accountName,
      window: "five-hour",
      scheduledAt: previewAt(usage.five_hour.resets_at),
    },
    {
      account: accountName,
      window: "seven-day",
      scheduledAt: previewAt(usage.seven_day.resets_at),
    },
  ];
}

async function unloadLaunchAgent(label: string): Promise<void> {
  const path = launchAgentPath(label);
  const uid = process.getuid?.() ?? 0;
  try {
    await execFileAsync("launchctl", ["bootout", `gui/${uid}`, path]);
  } catch {
    // not loaded
  }
  try {
    await unlink(path);
  } catch {
    // not present
  }
}

async function loadLaunchAgent(
  label: string,
  accountName: string,
  email: string | undefined,
  window: ReminderWindow,
  fireAt: Date,
): Promise<void> {
  await mkdir(LAUNCH_AGENTS_DIR, { recursive: true });
  const path = launchAgentPath(label);
  const message = notificationMessage(accountName, email, window);

  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${label}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${process.execPath}</string>
    <string>${chBinary()}</string>
    <string>_notify-internal</string>
    <string>--title</string>
    <string>Claude Helper</string>
    <string>--message</string>
    <string>${message}</string>
  </array>
  <key>StartCalendarInterval</key>
  <dict>
    <key>Month</key>
    <integer>${fireAt.getMonth() + 1}</integer>
    <key>Day</key>
    <integer>${fireAt.getDate()}</integer>
    <key>Hour</key>
    <integer>${fireAt.getHours()}</integer>
    <key>Minute</key>
    <integer>${fireAt.getMinutes()}</integer>
  </dict>
  <key>StandardOutPath</key>
  <string>${join(dirname(path), `${label}.out.log`)}</string>
  <key>StandardErrorPath</key>
  <string>${join(dirname(path), `${label}.err.log`)}</string>
</dict>
</plist>
`;

  await writeFile(path, plist, { mode: 0o644 });
  const uid = process.getuid?.() ?? 0;
  await execFileAsync("launchctl", ["bootstrap", `gui/${uid}`, path]);
}

async function scheduleWindowAt(
  accountName: string,
  email: string | undefined,
  window: ReminderWindow,
  resetsAt: string,
): Promise<ScheduleResult> {
  const fireAt = new Date(resetsAt);
  const label = launchAgentLabel(accountName, window);

  await unloadLaunchAgent(label);

  if (fireAt.getTime() <= Date.now() + 30_000) {
    await displayNotification(
      "Claude Helper",
      notificationMessage(accountName, email, window),
    );
    return { account: accountName, window, scheduledAt: "now (already due)" };
  }

  await loadLaunchAgent(label, accountName, email, window, fireAt);
  return { account: accountName, window, scheduledAt: fireAt.toISOString() };
}

async function scheduleAccountReminders(accountName: string): Promise<ScheduleResult[]> {
  const meta = await readAccountMeta(accountName);
  const targets = await accountReminderTargets(accountName);

  const scheduled: ScheduleResult[] = [];
  for (const target of targets) {
    if (target.skipped || !target.scheduledAt) {
      scheduled.push(target);
      continue;
    }
    if (target.scheduledAt === "now (already due)") {
      await displayNotification(
        "Claude Helper",
        notificationMessage(accountName, meta?.email, target.window),
      );
      scheduled.push(target);
      continue;
    }
    scheduled.push(
      await scheduleWindowAt(accountName, meta?.email, target.window, target.scheduledAt),
    );
  }

  return scheduled;
}

export async function scheduleAllReminders(): Promise<ScheduleResult[]> {
  const names = await listAccountNames();
  const results: ScheduleResult[] = [];

  for (const name of names) {
    results.push(...(await scheduleAccountReminders(name)));
  }

  return results;
}

export async function cancelAllReminders(): Promise<void> {
  let files: string[];
  try {
    files = await readdir(LAUNCH_AGENTS_DIR);
  } catch {
    return;
  }

  const prefix = `${LAUNCH_AGENT_PREFIX}.`;
  for (const file of files) {
    if (!file.startsWith(prefix) || !file.endsWith(".plist")) continue;
    const label = file.replace(/\.plist$/, "");
    await unloadLaunchAgent(label);
  }
}

export async function rescheduleRemindersIfEnabled(): Promise<ScheduleResult[] | null> {
  if (!(await areRemindersEnabled())) return null;
  return scheduleAllReminders();
}

export async function enableReminders(): Promise<ScheduleResult[]> {
  return scheduleAllReminders();
}

export function printScheduleResults(results: ScheduleResult[]): void {
  for (const r of results) {
    const window = windowLabel(r.window);
    if (r.skipped) {
      console.log(`  ${r.account} (${window}): skipped — ${r.skipped}`);
    } else {
      console.log(`  ${r.account} (${window}): ${r.scheduledAt}`);
    }
  }
}
