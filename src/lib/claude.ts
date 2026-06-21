import { spawn } from "node:child_process";

export function resolveClaudeBinary(): string {
  return process.env.CLAUDE_BIN ?? "claude";
}

export async function passthroughToClaude(args: string[]): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(resolveClaudeBinary(), args, {
      stdio: "inherit",
    });
    child.on("error", reject);
    child.on("close", (code, signal) => {
      if (signal) {
        process.kill(process.pid, signal);
        return;
      }
      resolve(code ?? 1);
    });
  });
}
