# AGENTS.md

Guidance for AI agents working in this repository.

## Project overview

**claude-helper** is a macOS-only Node.js CLI (`ch`) that wraps the [Claude Code CLI](https://docs.anthropic.com/en/docs/claude-code). It adds:

- **Account profiles** — save, swap, and log in to multiple Claude OAuth accounts
- **Usage** — query Anthropic usage limits for all saved accounts
- **Reminders** — schedule macOS notifications when 5-hour and 7-day usage windows reset

`ch` passes through to `claude` for any command that is not a built-in helper command.

## Requirements

- macOS (uses Keychain, `osascript`, and `launchd`)
- Node.js 20+
- `claude` on PATH (override with `CLAUDE_BIN`)

## Commands

```bash
npm install          # or npm ci if package-lock.json exists
npm run build        # compile TypeScript → dist/
npm run dev          # run via tsx without building
npm run install-local  # build + symlink ch → ~/.local/bin/ch
```

There is no test suite, linter, or formatter configured. After changes, run `npm run build` and verify behavior manually.

## Repository layout

```
src/
  index.ts           # CLI entry: routing, commander setup, claude passthrough
  commands/          # Command handlers (account, usage, remind)
  lib/               # Shared logic (accounts, keychain, notify, usage API, etc.)
dist/                # Build output (gitignored); referenced by bin field
scripts/install.sh   # Local install script
```

Add new helper commands under `src/commands/` and wire them in `src/index.ts`. Shared logic belongs in `src/lib/`.

## Architecture

### CLI routing (`src/index.ts`)

1. `_notify-internal` — hidden subcommand used by launchd agents to fire notifications
2. `_hook-auto-swap` — hidden subcommand invoked by Claude Code SessionStart/UserPromptSubmit hooks
3. `--version` / `-h` — handled locally when a `ch` command is present; otherwise forwarded to `claude`
4. If the first arg is not in `CH_ROOT_COMMANDS` (`account`, `usage`, `reminder`, `_notify-internal`), spawn `claude` with `stdio: "inherit"` and exit with its code
5. Otherwise, parse with Commander

### Data locations

| Path | Purpose |
|------|---------|
| `~/.ch/accounts/<name>/` | Saved profiles: `credentials.json`, `oauth-account.json`, `meta.json` |
| `~/.ch/settings.json` | App settings (reminders, auto-swap) |
| `~/.claude.json` | Active OAuth account metadata (read/written by `config.ts`) |
| `~/.claude/settings.json` | Claude Code settings; `ch account auto on` adds SessionStart/UserPromptSubmit hooks here |
| macOS Keychain (`Claude Code-credentials`) | Live OAuth tokens for the active session |
| `~/Library/LaunchAgents/com.gc.ch.reminder.*.plist` | Scheduled reminder agents |

Constants live in `src/lib/paths.ts`.

### Account swap flow

Swapping copies stored credentials into the macOS Keychain and updates `~/.claude.json`. Token validity is checked before usage-sensitive operations via `ensureValidToken` in `relogin.ts`, which can trigger an interactive `claude` login.

### Reminders

`notify.ts` fetches usage from the Anthropic OAuth usage API, computes reset times, and writes `launchd` plist files. At fire time, launchd invokes `ch _notify-internal`, which calls `displayNotification` via `osascript`.

## Coding conventions

- **TypeScript**, **ESM** (`"type": "module"`), **NodeNext** module resolution
- Use `.js` extensions in relative imports (e.g. `./lib/paths.js`)
- `strict: true` — keep types accurate; avoid `any`
- Prefer `node:fs/promises`, `node:child_process`, and existing lib helpers over new dependencies
- CLI output goes to stdout; errors to stderr; exit `1` on failure
- File modes: `0o600` for sensitive JSON, `0o700` for account directories
- Keep changes minimal — this is a small, focused CLI

## Environment variables

| Variable | Default | Purpose |
|----------|---------|---------|
| `CLAUDE_BIN` | `claude` | Path to Claude Code CLI |
| `CH_BIN` | built `dist/index.js` | Path to `ch` (used by launchd agents) |
| `CH_INSTALL_DIR` | `~/.local/bin` | Install target for `install-local` |

## User-facing CLI reference

```
ch usage [--json]
ch account list|current|save <name>|swap <name>|next|remove <name>|login <name>
ch account auto on|off|status|install-hooks|uninstall-hooks
ch reminder on|off|status
```

Note: README may list shorthand like `ch remind-on`; the implemented commands use `ch reminder on|off|status`.

## What to watch for

- **macOS-only** — do not add cross-platform abstractions unless explicitly requested
- **Credentials are sensitive** — never log tokens; respect existing file permissions
- **Passthrough behavior** — changes to argv routing in `index.ts` affect every non-helper `ch` invocation
- **Rebuild after edits** — `bin` points at `dist/index.js`, not `src/`
- **Launch agent labels** — use `LAUNCH_AGENT_PREFIX` from `paths.ts` to stay consistent

## Commit style

Recent history uses short, imperative subjects (e.g. "Add account swap and usage commands"). Match that tone. Do not commit unless asked.
