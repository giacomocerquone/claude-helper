import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { readKeychainCredentials } from "./keychain.js";
import type { KeychainCredentials } from "./keychain.js";
import { getTokenStatus, isTokenExpired } from "./token.js";
import { saveAccount } from "./accounts.js";

function whichClaude(): string {
  return process.env.CLAUDE_BIN ?? "claude";
}

export async function runClaudeLogin(): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(whichClaude(), ["auth", "login"], {
      stdio: "inherit",
    });
    child.on("error", reject);
    child.on("close", (code) => resolve(code ?? 1));
  });
}

async function promptYesNo(question: string): Promise<boolean> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await new Promise<string>((resolve) => {
    rl.question(`${question} [y/N] `, resolve);
  });
  rl.close();
  return answer.trim().toLowerCase() === "y" || answer.trim().toLowerCase() === "yes";
}

export interface EnsureValidTokenOptions {
  accountName?: string;
  context?: string;
  interactive?: boolean;
}

export async function ensureValidToken(options: EnsureValidTokenOptions = {}): Promise<boolean> {
  const { accountName, context = "this operation", interactive = true } = options;

  const credentials = await readKeychainCredentials();
  if (!credentials) {
    if (!interactive) return false;
    console.error(`No Claude credentials found for ${context}.`);
    const ok = await promptYesNo("Log in now with claude auth login?");
    if (!ok) return false;
    const code = await runClaudeLogin();
    if (code !== 0) return false;
    if (accountName) await saveAccount(accountName);
    return true;
  }

  const status = getTokenStatus(credentials);
  if (status.valid) return true;

  if (!interactive) return false;

  const label = accountName ? `account "${accountName}"` : "active account";
  console.error(`OAuth token for ${label} expired at ${status.expiresAt.toLocaleString()}.`);
  const ok = await promptYesNo("Re-login now with claude auth login?");
  if (!ok) return false;

  const code = await runClaudeLogin();
  if (code !== 0) return false;
  if (accountName) await saveAccount(accountName);
  return true;
}

export function isCredentialsTokenValid(credentials: KeychainCredentials): boolean {
  return !isTokenExpired(credentials.claudeAiOauth);
}
