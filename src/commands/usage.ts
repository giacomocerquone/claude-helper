import { listAccountNames, readAccountCredentials, readAccountMeta } from "../lib/accounts.js";
import { readKeychainCredentials } from "../lib/keychain.js";
import { ensureValidToken, isCredentialsTokenValid } from "../lib/relogin.js";
import { fetchUsage, formatUsageWindow, UsageApiError } from "../lib/usage-api.js";
import { getActiveAccountName } from "../lib/accounts.js";

async function printAccountUsage(name: string, isActive: boolean): Promise<void> {
  const meta = await readAccountMeta(name);
  const activeName = await getActiveAccountName();
  const credentials =
    isActive && name === activeName
      ? await readKeychainCredentials()
      : await readAccountCredentials(name);

  const header = `${name}${isActive ? " (active)" : ""}: ${meta?.email ?? "?"}`;
  console.log(`\n${header}`);

  if (!credentials) {
    console.log("  No credentials saved.");
    return;
  }

  if (!isCredentialsTokenValid(credentials)) {
    console.log("  Token expired — run: ch account login " + name);
    return;
  }

  try {
    const usage = await fetchUsage(credentials);
    console.log("  " + formatUsageWindow("5-hour", usage.five_hour));
    console.log("  " + formatUsageWindow("7-day", usage.seven_day));
  } catch (err) {
    if (err instanceof UsageApiError && (err.status === 401 || err.status === 403)) {
      console.log("  Token rejected — run: ch account login " + name);
      return;
    }
    throw err;
  }
}

export async function usageCommand(options: { json?: boolean; all?: boolean }): Promise<void> {
  if (options.all) {
    const names = await listAccountNames();
    const active = await getActiveAccountName();
    if (names.length === 0) {
      const ok = await ensureValidToken({ context: "usage" });
      if (!ok) process.exit(1);
      const creds = await readKeychainCredentials();
      if (!creds) process.exit(1);
      const usage = await fetchUsage(creds);
      if (options.json) {
        console.log(JSON.stringify({ active: usage }, null, 2));
      } else {
        console.log(formatUsageWindow("5-hour", usage.five_hour));
        console.log(formatUsageWindow("7-day", usage.seven_day));
      }
      return;
    }

    if (options.json) {
      const out: Record<string, unknown> = {};
      for (const name of names) {
        const creds =
          name === active
            ? await readKeychainCredentials()
            : await readAccountCredentials(name);
        if (!creds || !isCredentialsTokenValid(creds)) {
          out[name] = { error: "token expired" };
          continue;
        }
        try {
          out[name] = await fetchUsage(creds);
        } catch (err) {
          out[name] = {
            error: err instanceof Error ? err.message : String(err),
          };
        }
      }
      console.log(JSON.stringify(out, null, 2));
      return;
    }

    for (const name of names) {
      await printAccountUsage(name, name === active);
    }
    return;
  }

  const ok = await ensureValidToken({ context: "usage" });
  if (!ok) process.exit(1);

  const creds = await readKeychainCredentials();
  if (!creds) process.exit(1);

  const usage = await fetchUsage(creds);
  if (options.json) {
    console.log(JSON.stringify(usage, null, 2));
  } else {
    console.log(formatUsageWindow("5-hour", usage.five_hour));
    console.log(formatUsageWindow("7-day", usage.seven_day));
  }
}
