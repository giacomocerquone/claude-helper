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
ch account remove <name>  # delete a saved profile
ch account login <name>   # log in via claude and save as a named profile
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
