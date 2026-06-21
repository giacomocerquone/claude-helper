import {
  getActiveAccountName,
  listAccountNames,
  readAccountMeta,
  removeAccount,
  saveAccount,
  swapAccount,
} from "../lib/accounts.js";
import { readOAuthAccount } from "../lib/config.js";
import { runClaudeLogin } from "../lib/relogin.js";
import { rescheduleRemindersIfEnabled, printScheduleResults } from "../lib/notify.js";
import { readAccountCredentials } from "../lib/accounts.js";
import { isCredentialsTokenValid } from "../lib/relogin.js";
import { getTokenStatus } from "../lib/token.js";
import { readKeychainCredentials } from "../lib/keychain.js";
import { ensureValidToken } from "../lib/relogin.js";

export async function accountList(): Promise<void> {
  const names = await listAccountNames();
  const active = await getActiveAccountName();
  const oauth = await readOAuthAccount();

  if (names.length === 0) {
    console.log("No saved accounts.");
    if (oauth?.emailAddress) {
      console.log(`Active (unsaved): ${oauth.emailAddress}`);
    }
    return;
  }

  for (const name of names) {
    const meta = await readAccountMeta(name);
    const marker = name === active ? " *" : "";
    const creds = await readAccountCredentials(name);
    const tokenOk = creds ? isCredentialsTokenValid(creds) : false;
    const tokenLabel = tokenOk ? "" : " [token expired]";
    console.log(
      `${name}${marker}: ${meta?.email ?? "?"} (${meta?.organization ?? "no org"})${tokenLabel}`,
    );
  }

  if (!active && oauth?.emailAddress) {
    console.log(`\nActive (unsaved): ${oauth.emailAddress}`);
  }
}

export async function accountCurrent(): Promise<void> {
  const oauth = await readOAuthAccount();
  if (!oauth?.emailAddress) {
    console.log("Not logged in.");
    return;
  }

  const active = await getActiveAccountName();
  const creds = await readKeychainCredentials();
  const tokenStatus = creds ? getTokenStatus(creds) : null;

  console.log(`Email: ${oauth.emailAddress}`);
  console.log(`Organization: ${oauth.organizationName ?? "n/a"}`);
  console.log(`Profile: ${active ?? "(unsaved)"}`);
  if (tokenStatus) {
    console.log(
      `Token: ${tokenStatus.valid ? "valid" : "expired"} (expires ${tokenStatus.expiresAt.toLocaleString()})`,
    );
  }
}

export async function accountSave(name: string): Promise<void> {
  const meta = await saveAccount(name);
  console.log(`Saved account "${name}" (${meta.email}).`);

  const results = await rescheduleRemindersIfEnabled();
  if (results) {
    console.log("Reminders updated:");
    printScheduleResults(results);
  }
}

export async function accountSwap(name: string): Promise<void> {
  const targetCreds = await readAccountCredentials(name);
  if (targetCreds && !isCredentialsTokenValid(targetCreds)) {
    console.warn(`Warning: saved token for "${name}" is expired — you'll be prompted to re-login after swap.`);
  }

  const meta = await swapAccount(name);
  console.log(`Swapped to "${name}" (${meta.email}).`);

  const creds = await readKeychainCredentials();
  if (creds && !isCredentialsTokenValid(creds)) {
    const ok = await ensureValidToken({ accountName: name, context: "active account after swap" });
    if (!ok) {
      console.error("Swap complete but token still invalid.");
      process.exit(1);
    }
    await saveAccount(name);
  }

  const results = await rescheduleRemindersIfEnabled();
  if (results) {
    console.log("Reminders updated:");
    printScheduleResults(results);
  }
}

export async function accountRemove(name: string): Promise<void> {
  await removeAccount(name);
  console.log(`Removed account "${name}".`);

  const results = await rescheduleRemindersIfEnabled();
  if (results) {
    console.log("Reminders updated:");
    printScheduleResults(results);
  }
}

export async function accountLogin(name: string): Promise<void> {
  console.log(`Logging in — profile will be saved as "${name}"...`);
  const code = await runClaudeLogin();
  if (code !== 0) {
    console.error("Login failed.");
    process.exit(code);
  }

  const meta = await saveAccount(name);
  console.log(`Logged in and saved as "${name}" (${meta.email}).`);

  const results = await rescheduleRemindersIfEnabled();
  if (results) {
    console.log("Reminders scheduled:");
    printScheduleResults(results);
  }
}
