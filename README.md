# ypuf

**your property, unf\*ed.** Open-source software for landlords who manage their own rentals, built so your own AI agent can run all of it.

> Early days. The core works and is tested. There are no screens yet, and it isn't hosted anywhere.

## What works today

- **Properties and owners**, grouped into clusters you can share. Owners can be people or LLCs, with shares.
- **Roles.** Viewers see, managers add and edit, admins delete and invite.
- **Expenses** by IRS Schedule E line, with improvements kept apart.
- **Receipts, photos, and documents** (JPEG, PNG, WebP, HEIC, PDF).
- **Your agent.** Connect any MCP client to `/mcp`. It can do what you can, within your role. Deleting, inviting, and changing access wait for you to approve them.
- **A full export.** One ZIP with spreadsheets, a complete data file, and every file you stored.

What's next is in [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md).

## Run it on your computer

You need Node 24 or newer and [pnpm](https://pnpm.io).

```sh
pnpm install
pnpm types
cp .dev.vars.example .dev.vars   # then add a secret, as the file explains
pnpm db:local
pnpm dev
```

Emails aren't sent while developing. The sign-in code appears in the terminal.

## Commands

| Command                                      | What it does                         |
| -------------------------------------------- | ------------------------------------ |
| `pnpm check`                                 | Lint, types, and tests               |
| `pnpm set-limit sam@example.com 10 --remote` | Let one account hold more properties |

`PROPERTY_LIMIT` in `cloudflare.config.ts` sets how many properties each account gets. Self-hosting? Set it to `"unlimited"`, and change `CONTACT_EMAIL` to your own address.

## How it fits together

Everything ypuf can do is one list of operations in `src/server/operations`. The website and agents both call that list, so permissions, approvals, and the activity log work the same for both.

## License

[MIT](LICENSE)
