# ypuf

**your property, unf\*ed.** Open-source software for landlords who manage their own rentals, built so your own AI agent can run all of it.

![A street at night with three houses. Their windows are lit because each one needs something, such as a property tax bill due January 31.](docs/street.png)

> Early days. It works on your own computer, and it isn't hosted anywhere yet.

## What works today

- **Your street.** Each rental is a house drawn in its real colors under the real sky of its town. A lit window means that house needs you: a bill, a missing receipt, or a question from your AI. Handle it and the light goes out.
- **Expenses you can type like a spreadsheet**, in your own words. Say "pool guy" once and ypuf remembers which tax line that is. See the totals your way or the IRS way; both open to the same rows.
- **One payment, several lines.** Split a mortgage payment into interest, principal, taxes, and insurance, and it's still one payment with one receipt.
- **Tax time.** Your year laid out like Schedule E, with depreciation worked out, a list of what to check before you file, and plain answers to "is this a repair or an improvement?" Print it or download the spreadsheet. It's a worksheet for you and your tax preparer: not tax advice, and nothing gets filed.
- **Your old records, brought in for you.** Your AI goes through your spreadsheets, email, and folders and drafts every property and expense, with where it found each one. You tick what's right, and only that counts.
- **A mailbox for receipts.** Snap them on site, file them later. It notices when a receipt matches an expense you already entered.
- **Bills** with due dates. Paying one records the expense.
- **Properties and owners**, grouped into clusters you can share. Houses, condos, duplexes, up to apartment buildings with every unit on its own. Owners can be people or LLCs, with shares.
- **Roles.** Viewers see, managers add and edit, admins delete and invite.
- **Photos and papers** kept with each property (JPEG, PNG, WebP, HEIC, PDF).
- **Your agent.** Connect any MCP client to `/mcp`. It can do what you can, within your role. Deleting, inviting, and changing access wait for you to approve them.
- **A full export.** One ZIP with spreadsheets, a complete data file, and every file you stored.
- **A weekly backup to storage you own**, such as Cloudflare R2, Backblaze B2, or Amazon S3. Each file is sent once, into folders you can browse, and ypuf never deletes anything there. If it keeps failing, falls behind, or a file doesn't make it, your mailbox says so.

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

Then open http://localhost:8787. Emails aren't sent while developing. The sign-in code appears in the terminal.

## Commands

| Command                                      | What it does                         |
| -------------------------------------------- | ------------------------------------ |
| `pnpm check`                                 | Lint, types, tests, and build        |
| `pnpm db:local`                              | Update the database on your computer |
| `pnpm db:remote`                             | Update the hosted database           |
| `pnpm set-limit sam@example.com 10 --remote` | Let one account hold more properties |
| `pnpm ship`                                  | Put this version online              |

## Host your own

[docs/self-hosting.md](docs/self-hosting.md) goes through it step by step: your own address, in your own Cloudflare account, with no limits unless you set them.

Sign-in emails go through [Resend](https://resend.com) when you give it a key, with Cloudflare's own email as the backup. The keys to people's backup buckets are encrypted with your `BETTER_AUTH_SECRET`. If you change it, everyone has to connect their bucket again.

## How it fits together

Everything ypuf can do is one list of operations in `src/server/operations`. The website and agents both call that list, so permissions, approvals, and the activity log work the same for both. The website is in `src/client`, and what both sides share is in `src/shared`.

## License

[MIT](LICENSE)
