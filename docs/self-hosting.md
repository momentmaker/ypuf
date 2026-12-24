# Host your own ypuf

You get your own ypuf at your own address, in your own Cloudflare account. Nobody else can see your records, and there are no limits unless you set them. Plan on about half an hour, most of it making accounts.

> These steps were rehearsed without an account. Nobody has followed them on a brand-new Cloudflare account yet. If a step doesn't match what you see, please open an issue.

## What it costs

| What                  | Free                                                  | When you'd pay                               |
| --------------------- | ----------------------------------------------------- | -------------------------------------------- |
| Cloudflare Workers    | 100,000 requests a day                                | $5 a month for the paid plan. See below      |
| Cloudflare R2 (files) | 10 GB                                                 | About 2 cents a month for each GB after that |
| Cloudflare D1 (data)  | 5 GB                                                  | You won't need more                          |
| Sign-in emails        | 100 a day with Resend, or only to you with Cloudflare | More than that                               |

**Do you need the paid plan?** Cloudflare's free plan stops any request that computes for longer than 10 milliseconds. Everyday pages and requests from an AI stay under that: 3 to 7 milliseconds on our computer. Downloading everything and the weekly backup go over it: 30 to 50 milliseconds with 50 files. On the free plan they may stop partway. If they do, the $5 plan fixes it, and you don't have to change anything else.

## What you need

- A computer with Node 24 or newer, [pnpm](https://pnpm.io), and git.
- A [Cloudflare account](https://dash.cloudflare.com/sign-up). Turn on [R2](https://dash.cloudflare.com/?to=/:account/r2/overview) once. It's free up to 10 GB, but it goes through a checkout.
- An address. The best one is a domain that's already in your Cloudflare account, such as `rentals.example.com`. Without one, use the free address every account has: `https://ypuf.<your subdomain>.workers.dev`. You can see your subdomain under Workers & Pages.
- A way to send sign-in emails. Pick one:
  - **Resend**, to let other people in. Make a [free account](https://resend.com), add your domain, and make an API key that can only send.
  - **Cloudflare alone**, if you're the only one signing in. Onboard your domain under Email Sending, and add your own email address as a verified destination.

Either way, you need a domain to send from.

## Set it up

**1. Get ypuf**

```sh
git clone <the address of this repository> ypuf
cd ypuf
pnpm install
```

**2. Sign in to Cloudflare**

```sh
pnpm exec cf auth login
```

**3. Make the database and the storage for files**

```sh
pnpm exec cf d1 create --name ypuf
pnpm exec cf r2 buckets create --name ypuf-files
```

The first one prints a `uuid`. You need it next.

**4. Fill in your settings**

```sh
cp hosting.example.json hosting.json
```

| Setting                 | What to put there                                                                                                                                 |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `address`               | Where you'll open ypuf, such as `https://rentals.example.com`                                                                                     |
| `databaseId`            | The `uuid` from step 3                                                                                                                            |
| `emailFrom`             | The address sign-in emails come from. Its domain has to be the one you set up for sending                                                         |
| `people`                | Who can make an account, such as `["you@example.com"]`. Others get in when someone inside invites them. `"anyone"` opens it to the whole internet |
| `contactEmail`          | Shown to people who reach a limit. Leave it empty if there are no limits                                                                          |
| `propertyLimit`         | Properties for each account, or `"unlimited"`                                                                                                     |
| `storageLimitMb`        | Megabytes of files for each account, or `"unlimited"`                                                                                             |
| `backupRequestsPerHour` | Keep 40 on the free plan. On the paid plan, 1000 is fine                                                                                          |

**5. Make your secrets**

```sh
echo "BETTER_AUTH_SECRET=$(openssl rand -base64 32)" > secrets.env
```

If you use Resend, open `secrets.env` and add a second line: `RESEND_API_KEY=` and your key.

Save a copy of this file in your password manager. If you lose `BETTER_AUTH_SECRET` and make a new one, everyone is signed out and has to connect their backup bucket again. Git ignores both files, so they never end up in the code you share.

**6. Put it online**

```sh
pnpm ship --dry-run   # a rehearsal that changes nothing
pnpm ship
```

This sets up the database and puts ypuf at your address. A new domain can take a few minutes to start working.

**7. Sign in and look around**

Open your address and ask for a sign-in link. Then add a property and a receipt, and download everything from Settings.

## Connect your AI

Give it this address: your own, with `/mcp` at the end. You sign in and approve it in the browser. Settings shows the same address, and everything you've connected.

## Update it

```sh
git pull
pnpm install
pnpm ship
```

Your `hosting.json` and `secrets.env` stay as they are.

## If something goes wrong

- **"We couldn't send the email."** The domain in `emailFrom` isn't ready at Resend or Cloudflare, or the key is wrong. On Cloudflare's free plan, only your own verified addresses get email.
- **"This ypuf is private."** That email address isn't in `people`, and nobody invited it. Add it to `hosting.json` and run `pnpm ship` again.
- **You're signed out right away, or an AI can't connect.** `address` has to be exactly what's in the browser's address bar. Fix it and run `pnpm ship` again.
- **"Worker exceeded resource limits."** That's the free plan's 10 milliseconds. See [What it costs](#what-it-costs).
- **Anything else.** Watch what the server says while you try it again: `pnpm exec cf observability tail --worker ypuf`
- **You deleted something you need.** Cloudflare keeps every minute of the database for 7 days, or 30 on the paid plan. Run `pnpm exec cf d1 time-travel --help`. It brings back the records for everyone, but not the files.
