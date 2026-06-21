import { homedir } from "node:os";
import { join } from "node:path";

export const CH_HOME = join(homedir(), ".ch");
export const ACCOUNTS_DIR = join(CH_HOME, "accounts");
export const SETTINGS_PATH = join(CH_HOME, "settings.json");
export const AUTO_SWAP_CACHE_PATH = join(CH_HOME, "auto-swap-cache.json");
export const CLAUDE_SETTINGS_PATH = join(homedir(), ".claude", "settings.json");
export const CLAUDE_JSON_PATH = join(homedir(), ".claude.json");

export const KEYCHAIN_SERVICE = "Claude Code-credentials";
export const KEYCHAIN_ACCOUNT = process.env.USER ?? homedir().split("/").pop() ?? "user";

export const LAUNCH_AGENT_PREFIX = "com.gc.ch.reminder";
export const LAUNCH_AGENTS_DIR = join(homedir(), "Library", "LaunchAgents");

export const USAGE_API_URL = "https://api.anthropic.com/api/oauth/usage";

export const TOKEN_EXPIRY_BUFFER_MS = 5 * 60 * 1000;
