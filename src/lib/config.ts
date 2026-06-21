import { readFile, writeFile } from "node:fs/promises";
import { CLAUDE_JSON_PATH } from "./paths.js";

export interface OAuthAccount {
  accountUuid?: string;
  emailAddress?: string;
  organizationUuid?: string;
  organizationName?: string;
  organizationType?: string;
  displayName?: string;
  seatTier?: string;
  billingType?: string;
  hasExtraUsageEnabled?: boolean;
  [key: string]: unknown;
}

interface ClaudeJson {
  oauthAccount?: OAuthAccount;
  [key: string]: unknown;
}

export async function readClaudeJson(): Promise<ClaudeJson> {
  try {
    const raw = await readFile(CLAUDE_JSON_PATH, "utf8");
    return JSON.parse(raw) as ClaudeJson;
  } catch {
    return {};
  }
}

export async function readOAuthAccount(): Promise<OAuthAccount | null> {
  const data = await readClaudeJson();
  return data.oauthAccount ?? null;
}

export async function writeOAuthAccount(oauthAccount: OAuthAccount): Promise<void> {
  const data = await readClaudeJson();
  data.oauthAccount = oauthAccount;
  await writeFile(CLAUDE_JSON_PATH, `${JSON.stringify(data, null, 2)}\n`, {
    mode: 0o600,
  });
}
