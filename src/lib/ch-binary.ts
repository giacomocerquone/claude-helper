import { access } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export function resolveChBinary(): string {
  if (process.env.CH_BIN) return process.env.CH_BIN;
  return join(dirname(fileURLToPath(import.meta.url)), "..", "index.js");
}

export async function resolveChBinaryForHooks(): Promise<string> {
  if (process.env.CH_BIN) return process.env.CH_BIN;

  const installDir = process.env.CH_INSTALL_DIR ?? join(homedir(), ".local/bin");
  const localBin = join(installDir, "ch");
  try {
    await access(localBin);
    return localBin;
  } catch {
    return resolveChBinary();
  }
}
