# claude-helper

A small CLI (`ch`) for managing Claude accounts, checking usage limits, and getting macOS reminders when your windows reset.

> **Note:** This app is vibecoded — built quickly with AI assistance. Expect rough edges.

## Requirements

- macOS
- Node.js 20+
- [Claude Code CLI](https://docs.anthropic.com/en/docs/claude-code) (`claude`) on your PATH

## Install

```bash
git clone https://github.com/YOUR_USERNAME/claude-helper.git
cd claude-helper
npm run install-local
```

This builds the project and symlinks `ch` to `~/.local/bin`. Make sure that directory is on your PATH.

## Usage

`ch` passes through to `claude` for anything that is not a helper command below.

### Usage limits

```bash
ch usage              # usage limits for all saved accounts
ch usage --json       # same, as raw JSON
```

### Accounts

```bash
ch account list           # list saved profiles
ch account current        # show the active account
ch account save <name>    # save current credentials as a named profile
ch account swap <name>    # switch to a saved profile
ch account next           # switch to the account with most capacity
ch account next --dry-run # show which account would be selected
ch account remove <name>  # delete a saved profile
ch account login <name>   # log in via claude and save as a named profile
```

### Auto-swap

When enabled, `ch` installs Claude Code hooks in `~/.claude/settings.json`. They run in the **VS Code extension and CLI** on session start and before each prompt, swapping to another saved account if the active one is at or above the usage threshold (default 95%). Requires at least two saved accounts.

```bash
ch account auto on
ch account auto off
ch account auto status
ch account auto install-hooks
ch account auto uninstall-hooks
```

**`ch account auto on` options:**

| Option | Description |
|--------|-------------|
| `--threshold <percent>` | Swap when utilization reaches this % (1–100). Default: `95` |
| `--strategy <name>` | How to pick the next account: `lowest-utilization` (default), `round-robin`, or `priority` |
| `--priority <names>` | Comma-separated account names, used with `--strategy priority` (e.g. `work,personal`) |
| `--no-hooks` | Save auto-swap settings only; do not write hooks to `~/.claude/settings.json` |

**Examples:**

```bash
ch account auto on --threshold 90
ch account auto on --strategy round-robin
ch account auto on --strategy priority --priority work,personal
ch account auto install-hooks   # repair hooks if missing (e.g. after reinstalling ch)
```

### Reminders

macOS notifications when 5-hour and 7-day usage windows reset:

```bash
ch reminder on       # enable reminders for all accounts
ch reminder off      # disable reminders and remove scheduled notifications
ch reminder status   # show whether reminders are enabled
```

## License

MIT (or add your own — update as needed)
