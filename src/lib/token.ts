import { TOKEN_EXPIRY_BUFFER_MS } from "./paths.js";
import type { ClaudeAiOauth, KeychainCredentials } from "./keychain.js";

export function isTokenExpired(oauth: ClaudeAiOauth, bufferMs = TOKEN_EXPIRY_BUFFER_MS): boolean {
  return Date.now() + bufferMs >= oauth.expiresAt;
}

export function getAccessToken(credentials: KeychainCredentials): string {
  return credentials.claudeAiOauth.accessToken;
}

export interface TokenStatus {
  valid: boolean;
  expiresAt: Date;
  expired: boolean;
}

export function getTokenStatus(credentials: KeychainCredentials): TokenStatus {
  const expiresAt = new Date(credentials.claudeAiOauth.expiresAt);
  const expired = isTokenExpired(credentials.claudeAiOauth, 0);
  const valid = !isTokenExpired(credentials.claudeAiOauth);
  return { valid, expiresAt, expired };
}
