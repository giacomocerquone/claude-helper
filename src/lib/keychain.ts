import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { KEYCHAIN_ACCOUNT, KEYCHAIN_SERVICE } from "./paths.js";

const execFileAsync = promisify(execFile);

export interface ClaudeAiOauth {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  scopes: string[];
  subscriptionType?: string;
  rateLimitTier?: string;
}

export interface KeychainCredentials {
  claudeAiOauth: ClaudeAiOauth;
  mcpOAuth?: Record<string, unknown>;
}

export async function readKeychainCredentials(): Promise<KeychainCredentials | null> {
  try {
    const { stdout } = await execFileAsync("security", [
      "find-generic-password",
      "-s",
      KEYCHAIN_SERVICE,
      "-a",
      KEYCHAIN_ACCOUNT,
      "-w",
    ]);
    const trimmed = stdout.trim();
    if (!trimmed) return null;
    return JSON.parse(trimmed) as KeychainCredentials;
  } catch {
    return null;
  }
}

export async function writeKeychainCredentials(credentials: KeychainCredentials): Promise<void> {
  const payload = JSON.stringify(credentials);
  await execFileAsync("security", [
    "add-generic-password",
    "-U",
    "-a",
    KEYCHAIN_ACCOUNT,
    "-s",
    KEYCHAIN_SERVICE,
    "-w",
    payload,
  ]);
}

export async function deleteKeychainCredentials(): Promise<void> {
  try {
    await execFileAsync("security", [
      "delete-generic-password",
      "-a",
      KEYCHAIN_ACCOUNT,
      "-s",
      KEYCHAIN_SERVICE,
    ]);
  } catch {
    // already absent
  }
}
