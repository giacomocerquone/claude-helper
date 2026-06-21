import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ACCOUNTS_DIR } from "./paths.js";
import { readOAuthAccount, writeOAuthAccount, type OAuthAccount } from "./config.js";
import {
  deleteKeychainCredentials,
  readKeychainCredentials,
  writeKeychainCredentials,
  type KeychainCredentials,
} from "./keychain.js";

export interface AccountMeta {
  name: string;
  email?: string;
  organization?: string;
  savedAt: string;
}

interface StoredAccount {
  credentials: KeychainCredentials;
  oauthAccount: OAuthAccount;
  meta: AccountMeta;
}

function accountDir(name: string): string {
  return join(ACCOUNTS_DIR, name);
}

async function ensureAccountsDir(): Promise<void> {
  await mkdir(ACCOUNTS_DIR, { recursive: true, mode: 0o700 });
}

export async function listAccountNames(): Promise<string[]> {
  try {
    const entries = await readdir(ACCOUNTS_DIR, { withFileTypes: true });
    return entries.filter((e) => e.isDirectory()).map((e) => e.name).sort();
  } catch {
    return [];
  }
}

export async function readAccountMeta(name: string): Promise<AccountMeta | null> {
  try {
    const raw = await readFile(join(accountDir(name), "meta.json"), "utf8");
    return JSON.parse(raw) as AccountMeta;
  } catch {
    return null;
  }
}

async function readStoredAccount(name: string): Promise<StoredAccount | null> {
  const dir = accountDir(name);
  try {
    const [credentialsRaw, oauthRaw, metaRaw] = await Promise.all([
      readFile(join(dir, "credentials.json"), "utf8"),
      readFile(join(dir, "oauth-account.json"), "utf8"),
      readFile(join(dir, "meta.json"), "utf8"),
    ]);
    return {
      credentials: JSON.parse(credentialsRaw) as KeychainCredentials,
      oauthAccount: JSON.parse(oauthRaw) as OAuthAccount,
      meta: JSON.parse(metaRaw) as AccountMeta,
    };
  } catch {
    return null;
  }
}

export async function readAccountCredentials(name: string): Promise<KeychainCredentials | null> {
  const stored = await readStoredAccount(name);
  return stored?.credentials ?? null;
}

export async function saveAccount(name: string): Promise<AccountMeta> {
  const credentials = await readKeychainCredentials();
  if (!credentials) {
    throw new Error("No active Claude credentials in Keychain. Run: ch account login <name>");
  }

  const oauthAccount = await readOAuthAccount();
  if (!oauthAccount?.emailAddress) {
    throw new Error("No oauthAccount in ~/.claude.json. Run: claude auth login");
  }

  const meta: AccountMeta = {
    name,
    email: oauthAccount.emailAddress,
    organization: oauthAccount.organizationName,
    savedAt: new Date().toISOString(),
  };

  const dir = accountDir(name);
  await ensureAccountsDir();
  await mkdir(dir, { recursive: true, mode: 0o700 });

  await Promise.all([
    writeFile(join(dir, "credentials.json"), JSON.stringify(credentials, null, 2), { mode: 0o600 }),
    writeFile(join(dir, "oauth-account.json"), JSON.stringify(oauthAccount, null, 2), {
      mode: 0o600,
    }),
    writeFile(join(dir, "meta.json"), JSON.stringify(meta, null, 2), { mode: 0o600 }),
  ]);

  return meta;
}

export async function removeAccount(name: string): Promise<void> {
  await rm(accountDir(name), { recursive: true, force: true });
}

async function findAccountNameByEmail(email: string): Promise<string | null> {
  const names = await listAccountNames();
  for (const name of names) {
    const meta = await readAccountMeta(name);
    if (meta?.email === email) return name;
  }
  return null;
}

export async function swapAccount(name: string): Promise<AccountMeta> {
  const target = await readStoredAccount(name);
  if (!target) {
    throw new Error(`Account "${name}" not found. Run: ch account list`);
  }

  const currentCreds = await readKeychainCredentials();
  const currentOAuth = await readOAuthAccount();

  if (currentCreds && currentOAuth?.emailAddress) {
    const existingName = await findAccountNameByEmail(currentOAuth.emailAddress);
    const autoSaveName = existingName ?? emailToAccountName(currentOAuth.emailAddress);
    await saveAccount(autoSaveName);
  }

  await deleteKeychainCredentials();
  await writeKeychainCredentials(target.credentials);
  await writeOAuthAccount(target.oauthAccount);

  return target.meta;
}

export function emailToAccountName(email: string): string {
  return email.split("@")[0]?.replace(/[^a-zA-Z0-9._-]/g, "_") ?? "account";
}

export async function getActiveAccountName(): Promise<string | null> {
  const oauth = await readOAuthAccount();
  if (!oauth?.emailAddress) return null;
  return findAccountNameByEmail(oauth.emailAddress);
}
