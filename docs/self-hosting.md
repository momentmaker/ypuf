# Host your own ypuf

You get your own ypuf at your own address, in your own Cloudflare account. Nobody else can see your records, and there are no limits unless you set them. Plan on about half an hour, most of it making accounts.

> [demo.ypuf.com](https://demo.ypuf.com) was put online with these steps. Nobody has followed them on a brand-new Cloudflare account yet, or tried them with real email. If a step doesn't match what you see, please open an issue.

## What it costs

| What                  | Free                                                  | When you'd pay                               |
| --------------------- | ----------------------------------------------------- | -------------------------------------------- |
| Cloudflare Workers    | 100,000 requests a day                                | $5 a month for the paid plan. See below      |
| Cloudflare R2 (files) | 10 GB                                                 | About 2 cents a month for each GB after that |
| Cloudflare D1 (data)  | 5 GB                                                  | You won't need more                          |
| Sign-in emails        | 100 a day with Resend, or only to you with Cloudflare | More than that                               |

**Do you need the paid plan?** Cloudflare's free plan stops any request that computes for longer than 10 milliseconds. Everyday pages and requests from an AI stay under that: 3 to 7 milliseconds on our computer. Downloading everything and the weekly backup go over it: 30 to 50 milliseconds with 50 files. On the free plan they may stop partway. The PDF of a paper that everyone signed takes about 40 milliseconds, so signing needs the paid plan. If something stops, the $5 plan fixes it, and you don't have to change anything else.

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
git clone https://github.com/momentmaker/ypuf.git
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

Cloudflare picks the city the database lives in, and you can't move it afterwards. To see which one you got, run this and look for `served_by_colo`, an airport code:

```sh
pnpm exec cf d1 query <the uuid> --sql "select 1"
```

ypuf is fastest when it runs in the same city, which is what `runNear` below is for. `IAD` is Virginia, so that's `aws:us-east-1`. If yours is far from any cloud region, such as `MIA`, delete the empty database and make it again.

**4. Fill in your settings**

```sh
cp hosting.example.json hosting.json
```

| Setting                 | What to put there                                                                                                                                          |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `address`               | Where you'll open ypuf, such as `https://rentals.example.com`                                                                                              |
| `databaseId`            | The `uuid` from step 3                                                                                                                                     |
| `countiesDatabaseId`    | Only for [property taxes](#property-taxes), and not in the example file. Leave it out to go without them                                                   |
| `emailFrom`             | The address sign-in emails come from. Its domain has to be the one you set up for sending                                                                  |
| `people`                | Who can make an account, such as `["you@example.com"]`. Others get in when someone inside invites them. `"anyone"` opens it to the whole internet          |
| `isOpeningSoon`         | Set it to `true` to show strangers the front page and let them leave an email address, while only `people` can sign in. Not in the example file. See below |
| `contactEmail`          | Shown to people who reach a limit. Leave it empty if there are no limits                                                                                   |
| `inboxDomain`           | Where people can email receipts, such as `example.com`. Leave it empty until you've [set that up](#take-receipts-by-email)                                 |
| `sourceUrl`             | Where people can read your copy's code, if you share it. The landing page then says it's open source, with a link. Leave it empty otherwise                |
| `runNear`               | A cloud region close to your database, such as `aws:us-east-1`, which makes every page faster. Not in the example file                                     |
| `runBy`                 | You or your company, if other people will use your ypuf. It adds `/privacy` and `/terms`, which name you. Not in the example file. See below               |
| `lawOf`                 | The state whose law your terms follow, such as `Texas`. Leave it out and the terms don't say                                                               |
| `propertyLimit`         | Properties for each account, or `"unlimited"`                                                                                                              |
| `storageLimitMb`        | Megabytes of files for each account, or `"unlimited"`                                                                                                      |
| `backupRequestsPerHour` | Keep 40 on the free plan. On the paid plan, 1000 is fine                                                                                                   |
| `receiptReadsPerMonth`  | Receipts that Claude reads for each person, or `"unlimited"`. Only counts once you [set that up](#have-receipts-read)                                      |
| `rentLookupsPerMonth`   | How often everyone together may look up rents in any 31 days, or `"unlimited"`. Only counts once you [set that up](#see-what-others-ask-for-rent)          |

**People who want to hear from you.** With `isOpeningSoon`, or when `people` is `"anyone"`, someone who checks an address on `/check` can ask for one email when the county's new values are out. That email goes out after you load them, two an hour, so it shares Resend's 100 free emails a day with sign-ins. With `isOpeningSoon` they can also ask to hear when you open. Changing `people` to `"anyone"` (and taking `isOpeningSoon` out) sends those, so only do it when you mean it. `pnpm waiting --remote` says how many are on the list.

If you set `runBy`, read both pages before you let anyone in. They describe ypuf as it comes: Cloudflare's paid plan, with the data in the United States, and Resend for email. If you have receipts read, they name Anthropic, too, and RentCast if you look up rents. If yours is different, change `src/client/pages/Privacy.tsx` and `Terms.tsx`. No lawyer has checked them.

**5. Make your secrets**

```sh
echo "BETTER_AUTH_SECRET=$(openssl rand -base64 32)" > secrets.env
```

If you use Resend, open `secrets.env` and add a second line: `RESEND_API_KEY=` and your key.

Save a copy of this file in your password manager. If you lose `BETTER_AUTH_SECRET` and make a new one, everyone is signed out, has to connect their backup bucket again, and has to turn on notifications again. Git ignores both files, so they never end up in the code you share.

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

An AI that you text, such as Instinct, may have no place for an address. For that one, make a login in Settings and save it in its vault. It signs in at `/agent` on your ypuf, and `/agents.md` tells it how. If your ypuf is behind a firewall, or at your computer's own address (`localhost`), an AI on the internet can't reach it.

## Have receipts read

This one is optional. Someone adds a photo or PDF of a receipt, and [Claude](https://claude.com) fills in the store, date, amount, and tax line for them to check. Each person has to turn it on for themselves, because it sends their receipts to Anthropic. Until you give ypuf a key, nobody is offered it.

1. In the [Claude Console](https://platform.claude.com/settings/workspaces/new), make a workspace for ypuf, and give it a [spend limit](https://platform.claude.com/spending/spend-limits). Then make an [API key](https://platform.claude.com/keys/api-keys). For **Scope**, choose that workspace, because a key for the whole organization doesn't work here. For **Expires**, choose **Never**, or reading stops that day.
2. Add a line to `secrets.env`: `ANTHROPIC_API_KEY=` and your key.
3. Run `pnpm ship`.

Good to know:

- The same key reads the label of a water heater, an AC, or a fridge for the house book. A label counts like a receipt.
- It also reads a signed lease, only when someone picks one on the new-lease page and asks for it. A lease counts like a receipt, too, and costs about a third of a cent. ypuf looks at the first 30 pages.
- A receipt costs about $0.0007 with Claude Haiku 5.5. That's from 41 real ones in December 2026, so 100 a month is about 7 cents.
- Cloudflare Images shrinks each photo first and drops where it was taken. The first 5,000 a month are free. The small photos on ypuf's pages count, too, each one once. After 5,000, pages show the originals, and photos of receipts can't be read until the next month.
- PDFs longer than about ten pages, or bigger than 10 MB, aren't read.
- To try it while developing, put the same line in `.dev.vars`.
- To turn it off for everyone, delete the secret `ANTHROPIC_API_KEY` in the Cloudflare dashboard, and the line in `secrets.env`.

## See what others ask for rent

This one is optional. Before a lease ends, someone can see what similar homes nearby ask, from [RentCast](https://www.rentcast.io/api). It gets the address of that rental, the kind of home, the rooms, and the size, and only when a person taps for it. Without a key, the page still has the government's rents, what went up, and words to give to your own AI so that it looks for you.

1. Make a RentCast account, and turn on a plan on its API page. The free one has 50 requests a month. A new key doesn't work until a plan is on.
2. Add a line to `secrets.env`: `RENTCAST_API_KEY=` and your key.
3. Run `pnpm ship`.

Good to know:

- RentCast charges $0.20 for each request past the free 50, without asking (December 2026). So ypuf stops at 45 in any 31 days, for everyone together. With a bigger plan, raise `rentLookupsPerMonth`.
- A look is only possible when there is a new rent to pick: in the last 90 days of a lease that isn't renewed yet, or any time when it goes from month to month.
- One person gets up to 15 of those, and the same rental can be looked up again after 30 days. Once they're used up, the page has words for your own AI instead.
- A demo never asks RentCast, even when it has a key.
- To try it while developing, put the same line in `.dev.vars`. Those requests come out of the same 50, but your computer and your website each keep their own count, so take the line out again when you’re done.

The government's rents come with ypuf, in `public/rents`. HUD puts out new ones every October. `pnpm rents` fetches them from its open data service, which can be a few months behind.

## Take receipts by email

This one is optional. Each group of properties gets its own address, such as `receipts+k7m2w9xq4tnb3hdz@example.com`. Forward a receipt there, and its PDFs and photos wait in the mailbox to be filed.

You need a domain in your Cloudflare account that can receive email through Cloudflare. If the domain already gets email somewhere else, such as Google Workspace or Outlook, don't use that one: turning this on replaces the records that deliver it.

1. In the Cloudflare dashboard, open **Compute > Email Service > Email Routing** and add your domain. Cloudflare adds the DNS records it needs.
2. In its **Settings**, turn on **subaddressing**. Without it, mail to an address with a `+` in it never reaches ypuf.
3. Put the domain in `hosting.json` as `inboxDomain`, and run `pnpm ship`. This makes the rule that hands mail for `receipts@` your domain to ypuf. Your other addresses and a catch-all keep working as they do.
4. In ypuf, open **Settings**, get your address, and email a photo to it. It shows in the mailbox.

Good to know:

- Whoever has the address can put files in that mailbox, and nothing else. If it gets out, replace it in Settings, and the old one stops working.
- ypuf keeps only attached PDFs and photos up to 20 MB, and checks what they are by their contents. It never reads the subject or the text, so an email can't tell an AI what to do. A receipt that is only text in the email has to be saved as a PDF first.
- Cloudflare takes emails up to 25 MB. ypuf stops for the day after about 200 from one address.
- An unknown address gets no answer.
- Gmail and others ask you to confirm before they forward everything by themselves. They send a code to the address, and ypuf doesn't show it. Forward receipts one at a time, or send them from your phone.
- On Cloudflare's free plan, a big attachment can go over the 10 milliseconds that a request may compute. See [What it costs](#what-it-costs).

> Nobody has tried this on a real domain yet. These steps come from [Cloudflare's own pages](https://developers.cloudflare.com/email-service/). If one doesn't match what you see, please open an issue.

## Property taxes

This one is optional too. It covers rentals in Travis and Williamson counties, Texas. What the counties say about homes goes into a second database, because it's far bigger than your own records: about 130 MB for both. It has facts about homes, and never who owns them.

It needs Cloudflare's paid plan while you load it. Both counties together come to about 2.4 million written rows, and the free plan stops at 100,000 a day.

1. Make the database, and put the `uuid` it prints in `hosting.json` as `countiesDatabaseId`:

   ```sh
   pnpm exec cf d1 create --name ypuf-counties
   ```

2. Run `pnpm ship`.
3. Load Williamson. This downloads its open data by itself:

   ```sh
   pnpm counties williamson --remote
   ```

4. Load Travis. First download this year's appraisal export, a big zip, from [traviscad.org/publicinformation](https://traviscad.org/publicinformation):

   ```sh
   pnpm counties travis ~/Downloads/<the zip> --remote
   ```

If a load stops partway, run the same command again with `--resume`. Until it's done, that county says it has no records.

**When to load again.** Twice a year, and one command knows when:

```sh
pnpm counties new --remote
```

It loads the spring values from April 15 on, once most notices are out, and the final ones as soon as a county has them. Any other time it says `nothing new`. Before it replaces a county, it checks that the homes it has still have the same addresses and sizes in the new file, so a moved column can't fill your database with nonsense. Loading spring values is also what sends the emails that strangers asked for on `/check`.

**Let GitHub do it.** If your copy of ypuf is on GitHub, `.github/workflows/county-values.yml` runs that command for you every Monday and Thursday from April to October. It does nothing until you set it up:

1. In Cloudflare, [make an API token](https://dash.cloudflare.com/profile/api-tokens) with one permission: Account, D1, Edit. That lets it into every D1 database in the account, so treat it like a password.
2. Hand it to GitHub, with your account's ID and the `countiesDatabaseId` from your hosting file. With a demo, give both ids with a space between them. Each command asks for the value, so none of it ends up in your terminal's history:

   ```sh
   gh secret set CLOUDFLARE_API_TOKEN
   gh secret set CLOUDFLARE_ACCOUNT_ID
   gh secret set COUNTIES_DATABASE_IDS
   ```

3. Try it: `gh workflow run county-values.yml`.

GitHub emails you when a run fails. When a county changed its files, nothing is loaded and the old values stay. When the database stops answering in the middle of a load, it tries three more times. If that doesn't help either, that county has no records until the next run, or until you start one yourself. GitHub also turns off scheduled runs in a public repository after 60 days without a commit. It emails you about that too, and turning them back on is one click.

**Homes that don't exist.** To show ypuf to people without showing anyone's real house, list some in a file and run `pnpm counties made-up <the file> --remote`. `scripts/counties/made-up.example.json` has the demo's three rentals. Each one gets 15 neighbors. `marketValue` is what the county says, and `similarHomes` is where the middle of the neighbors ends up. Running it again replaces them. Loading a real county leaves them alone and moves them to its year. `taxYear` only counts for a county you haven't loaded; otherwise they take the year of the real ones.

## Run a demo

The demo is ypuf with one setting changed. Anyone can open it without signing up and gets made-up rentals, which are deleted a day later. No email goes out, and nobody can keep an account. Keep it apart from your own ypuf: it needs its own name, address, database, and storage.

1. Make its database and storage:

   ```sh
   pnpm exec cf d1 create --name ypuf-demo
   pnpm exec cf r2 buckets create --name ypuf-demo-files
   ```

2. Copy `hosting.example.json` to `hosting.demo.json`. Fill it in, and add two lines: `"name": "ypuf-demo"` and `"isDemo": true`. Set `people` to `"anyone"`.
3. Make its secret: `echo "BETTER_AUTH_SECRET=$(openssl rand -base64 32)" > secrets.demo.env`
4. Put it online. `HOSTING=demo` makes every command use the demo's files instead of yours:

   ```sh
   HOSTING=demo pnpm ship
   ```

For the property tax pages, make a counties database for it too, as in [Property taxes](#property-taxes), and load `scripts/counties/made-up.example.json` too. The very first visitor waits about ten seconds while the rentals are made up. Everyone after that gets a copy in a second or two. A fresh set is made every day in the background.

## Update it

```sh
git pull
pnpm install
pnpm ship
```

Your `hosting.json` and `secrets.env` stay as they are. If you also run a demo, update it with `HOSTING=demo pnpm ship`.

## If something goes wrong

- **"We couldn't send the email."** The domain in `emailFrom` isn't ready at Resend or Cloudflare, or the key is wrong. On Cloudflare's free plan, only your own verified addresses get email.
- **"This ypuf is private."** That email address isn't in `people`, and nobody invited it. Add it to `hosting.json` and run `pnpm ship` again.
- **You're signed out right away, or an AI can't connect.** `address` has to be exactly what's in the browser's address bar. Fix it and run `pnpm ship` again.
- **"Worker exceeded resource limits."** That's the free plan's 10 milliseconds. See [What it costs](#what-it-costs).
- **"ypuf can't read receipts right now."** The key is wrong, or its workspace reached its spend limit. The Claude Console shows which.
- **An emailed receipt never shows up.** In **Settings**, open your cluster under **Sharing**, and look under **What changed**. If the email isn't there either, check that subaddressing is on, and that `receipts@` has a rule in Email Routing.
- **Anything else.** Watch what the server says while you try it again: `pnpm exec cf observability tail --worker ypuf`
- **You deleted something you need.** Cloudflare keeps every minute of the database for 7 days, or 30 on the paid plan. Run `pnpm exec cf d1 time-travel --help`. It brings back the records for everyone, but not the files.
