import {
  cancelAllReminders,
  enableReminders,
  printScheduleResults,
} from "../lib/notify.js";
import { setRemindersEnabled, areRemindersEnabled } from "../lib/settings.js";

export async function remindOn(): Promise<void> {
  await setRemindersEnabled(true);
  console.log("Reminders enabled. Scheduling for all accounts...");
  const results = await enableReminders();
  printScheduleResults(results);
}

export async function remindOff(): Promise<void> {
  await setRemindersEnabled(false);
  await cancelAllReminders();
  console.log("Reminders disabled and all scheduled notifications removed.");
}

export async function remindStatus(): Promise<void> {
  const enabled = await areRemindersEnabled();
  console.log(`Reminders: ${enabled ? "enabled" : "disabled"}`);
}
