# ypuf

**your property, unf\*ed.** Open-source software for landlords who manage their own rentals, built so your own AI agent can run all of it.

![A street at night with three houses. Their windows are lit because each one needs something, such as a property tax bill due January 31.](docs/street.png)

> **Try it at [demo.ypuf.com](https://demo.ypuf.com).** Made-up rentals, no sign-up, and an AI to ask. It's early days: you can host your own, but you can't open an account at ypuf.com yet.

## What works today

- **Your street.** Each rental is a house drawn in its real colors under the real sky of its town. A lit window means that house needs you. ypuf asks one thing at a time, with the answer ready: “Priya is 12 days late”, and the text to them is written. Alike things, such as the same bill at five homes, are one question. Say yes, or put it off until tomorrow. What isn’t due yet waits, and comes up when it’s time. After the last one, night falls on the street.
- **Rent.** Who lives where, who paid, and who's late. Drop in your bank's CSV and ypuf finds the payments. What it isn't sure about, it asks. It writes the reminder, and nothing goes to a tenant until you say so. It never moves money.
- **Deadlines you'd rather not miss.** Deposits, new locks, late fees, and leases that end, by Texas law, with how many days are left. Move-in and move-out photos sit side by side, room by room.
- **Your week.** What came in, what went out, what your AI did, and what's still open. By email on Monday at 7, if you like.
- **Your year.** Everything you handled, on a picture of your street with every light out. It has no names or addresses, so you can show it around.
- **Expenses you can type like a spreadsheet**, in your own words. Say "pool guy" once and ypuf remembers which tax line that is. See the totals your way or the IRS way; both open to the same rows.
- **One payment, several lines.** Split a mortgage payment into interest, principal, taxes, and insurance, and it's still one payment with one receipt.
- **Tax time.** Your year laid out like Schedule E, with depreciation worked out, a list of what to check before you file, and plain answers to "is this a repair or an improvement?" Print it, or get the tax pack: one ZIP for your tax preparer with the worksheet, every expense, and every receipt, filed by rental and tax line. It's a worksheet for you and your tax preparer: not tax advice, and nothing gets filed.
- **Your old records, brought in for you.** Your AI goes through your spreadsheets, email, and folders and drafts every property and expense, with where it found each one. You tick what's right, and only that counts.
- **Your old lease, read for you.** Add the PDF or photos of a signed lease, and ypuf fills in the tenants, dates, rent, and deposit. Each answer says which page it's from, and what the lease says in two ways gets a mark. (Claude does the reading, only for the lease you pick. When you host ypuf yourself, that's a setting.)
- **It takes over what you repeat.** Paid the HOA dues on their day three times? Wrote to late tenants three times? Filed the yard guy’s receipts the same way three times? ypuf offers to do it from now on. One page says everything it does by itself, with a switch for each. It never signs, pays, or moves money.
- **A mailbox for receipts.** Snap them on site, or drop them on the page from your computer, and file them later. Typing an expense in yourself? Its receipt goes along. It notices when a receipt matches an expense you already entered.
- **Receipts that fill themselves in.** Turn it on, and Claude reads each one: the store, date, amount, tax line, and which rental it was for. What it isn't sure about is marked, and nothing counts until you file it. Off until you say so. (When you host ypuf yourself, it takes a key.)
- **An app on your phone.** After your first receipt, ypuf offers to go on your home screen: one tap on Android, and pictures of where to tap on an iPhone. With no signal it still opens and takes receipts. They wait on your phone and go up by themselves.
- **A few notifications.** A tenant says it can't wait, a partner or your AI writes down rent, or somebody signs or says no. A tap opens the right page, and the icon shows how many things need you. Off until you turn it on, for each phone and computer by itself.
- **Receipts by email.** Get your own address and forward receipts to it. Their PDFs and photos wait in your mailbox. (When you host ypuf yourself, this is a setting.)
- **Bills that come back on their own.** Mortgage, insurance, HOA dues, lawn care. Pay one and the next is already there. A mortgage payment splits itself into interest, principal, and escrow. What the bank pays by itself just shows up in your books.
- **A house to look into.** A home's page shows its rooms. A lit one needs you, and a tap says what for. On Money, the porch light is on at every door where rent is late. Every page has its own drawing, and Everything shows all of them at once. Rent shows the last twelve months as windows, a repair has a van on its way, and one bar per home shows where the rent went.
- **One box for everything.** Type "Marcus paid 1450", "84.12 Home Depot, Cedar", or "the sink leaks in Unit B". ypuf says what it understood, asks for what's missing, and writes it down once you say so, with an Undo. A receipt, a lease, or a file from your bank can go in the same box. Anything else is a search: a store, half a phone number, an amount, or a day will do. It follows rules, so nothing you type goes to an AI.
- **A book for each house.** Take a photo of the label on the water heater, the AC, or the fridge. ypuf keeps the model, the age, and the warranty. When something breaks, it says "still under warranty" before you pay anyone, and has a note ready for whoever comes.
- **What you kept.** One bar for each rental: where the rent went, and what was left of it a month, after every cost and the loan.
- **Papers for Texas rentals.** An application, a lease, a pet agreement, a guaranty, a move-in checklist, a renewal, and notices for late rent or a broken lease, filled in with what ypuf knows and ready to print. They are templates, written from the Texas Property Code, and not a substitute for the advice of an attorney. Once a month, GitHub compares the law behind them with the official text, word for word, and opens an issue when something changes.
- **Move-in day, all in one list.** For new tenants, the lease has a list of what's left: the signed lease, the deposit, the locks, the smoke alarms, the keys. It only shows what these tenants need, and ticks off what ypuf already knows. They look at your photos of each room, add what you missed, and sign, so nobody argues about it when they leave.
- **Move-out day, signed too.** Take a photo of each room once they're out. They see it next to the photo from the day they moved in, add what they see differently, and sign on their phone. The paper says nothing about who pays. It asks where their deposit should go, and that address lands on your lease.
- **Signed on a phone.** Send a renewal, a lease, or a pet agreement by email. Each tenant reads it and signs with a finger, without an account. You sign last, and then everyone gets the PDF, with a page on who signed when. A renewal goes into your records by itself. Whoever hasn't signed after 3 days gets one friendly reminder, and after 5 days it's on your home screen, so you can call. For a home from before 1978, EPA's booklet about lead goes along with the lease, the way the law wants it.
- **Your lawyer's lease, filled in.** Add any PDF, and ypuf suggests what goes on its lines and in its boxes. Drag things where they belong once. After that, it fills itself in for each tenant, ready to save or to sign.
- **The new rent.** Before a lease ends, see what similar homes nearby ask and how long they stay listed, what your bills went up by, and what an empty month would cost you. You pick the number, and ypuf writes the offer.
- **What went up.** When a repeating bill costs more than last time, ypuf says so, with what that adds up to in a year. It also adds up what every bill on your list will cost over the next 12 months.
- **The property tax bill, before it comes.** Each fall, ypuf puts one on your list for every rental in Texas, due January 31, with about how much it will be. Type in the real amount when it arrives. If your lender pays it, say so once.
- **What's ahead.** One road with everything that has a day in the next year: bills, repairs, leases that end, people moving in or out, warranties, the tax return, the last day to protest, and the next hard freeze.
- **Repairs**, from "the sink leaks" to who's coming to what it cost. Marking one as done records the expense.
- **A sticker for each home.** Print it and put it inside a cabinet door. It shows where the water shuts off, with your own photo of the valve, and whoever lives there can scan it and tap a picture of what broke. No account, and hardly any typing. It also answers what they'd text you about: trash day, the Wi-Fi, parking, and how to pay rent.
- **Hard freezes.** When one is coming, there's a message ready for every tenant: how to keep the pipes from bursting, and where their own water shuts off. Email it, text it from your phone, or have your AI text it. The street gets icicles. It gets your real weather all year, too.
- **A price book.** Ask whether a quote is fair. It answers with what at least five other landlords in the area paid, never with who they are, and only counts people who chose to share.
- **Your actual house on your street.** Type an address, and the county's records fill in the type, size, and year built. Tap a photo of it, and the drawing takes its colors. The photo stays on your device.
- **A street that knows what day it is.** A van on the day of a repair, a sign while your ad is up, a truck on moving day, and bins before trash day. With many rentals, the ones that need you are up front, and the rest sleep on the hill.
- **Property tax cases** for Travis and Williamson counties, Texas. ypuf holds each rental up against homes just like it in the county's own records, and says whether it's worth protesting. If it is, you get the packet to sign and send, with every home and the math, and it keeps track until it's settled. If it isn't, it says so. You file it, not ypuf.
- **An address check for anyone.** `/check` says whether a home in those counties is valued higher than its neighbors, without an account. It never says who owns it. Anyone can leave an email address there and hear once, when the next values come out.
- **Properties and owners**, grouped into clusters you can share. Houses, condos, duplexes, up to apartment buildings with every unit on its own. Owners can be people or LLCs, with shares.
- **Roles.** Viewers see, managers add and edit, admins delete and invite.
- **Rental listings.** Write one next to a live preview. ypuf uses the facts it already has, says what's missing, and points out wording that can break fair housing rules. Then **Copy for your AI** hands the listing to your agent with step-by-step instructions for Zillow, HotPads, or any other site. You sign in and say yes before anything goes up.
- **One sign for the yard, for good.** Print a sheet with a code. Whoever scans it sees your ad, reads how you choose, and applies on their phone, without an account and without a Social Security number. Adults who apply together each do their own part. You see who's first in line, how many times the rent they make, and by when Texas wants an answer. Say yes, and the lease starts with their names already in it. Say no, and the email has what federal law wants in it. While no ad is up, the sign only says that the home isn't for rent.
- **The proof folder.** If it comes to court over rent or a deposit, ypuf makes one PDF for the judge: the signed lease, the rent line by line, what you wrote them, the notice with a photo of how they got it, and each room before and after, side by side. Every page has a number, and the first one says where to find what. It only says what your records say. Before you go, ypuf tells you what's missing, such as a notice whose days aren't over yet.
- **Photos and papers** kept with each property (JPEG, PNG, WebP, HEIC, PDF). Tap a photo to see it as large as your screen, and swipe through the rest. Rename it or delete it right there, and get it back for 30 days if that was a mistake. Drop a whole folder on the page, or pick several to move, download, or delete. ypuf makes big photos lighter before it sends them and keeps the day they were taken. What a phone writes into a JPEG about the place stays out.
- **Your agent.** Connect any MCP client to `/mcp`. It can do what you can, within your role. Booking a repair, writing to a tenant, deleting, inviting, and changing access wait for you to approve them.
- **ypuf writes to your tenants for you.** Turn on a rule once, and it emails them by itself, in your name: rent that's late, who's coming for a repair, or a hard freeze. No AI needed. Before you turn one on, it shows you who it would write to right now, and every word. Rather text? A late tenant has a button on your street that opens your own texting app with the words filled in.
- **Undo for your AI.** See everything it changed, visit by visit, and take back one thing or all of it, for 90 days. What you changed since stays.
- **House rules for your AI.** "Repairs up to $200 with my plumber, go ahead." Write them once, and ypuf holds every AI to them. It keeps a list of what went ahead without asking.
- **Your AI can text for you.** ypuf has no phone, so it hands an AI that does the numbers and the exact words, once you or your house rules say yes. It keeps a record of what went out.
- **An AI you text works, too.** Instinct and others like it have a phone number and a vault, but no place to add a connector. Make yours a login of its own in Settings, save it in its vault, and it signs in on a page made for AIs. It never sees the password, and you can cut it off at any time.
- **In English or Chinese.** ypuf goes by your browser's language, and Settings changes it on every device. A tenant who scans a sticker gets it, too. What goes to a tenant, the county, or your tax preparer stays in English.
- **A full export.** One ZIP with spreadsheets, a complete data file, and every file you stored.
- **A weekly backup to storage you own**, such as Cloudflare R2, Backblaze B2, or Amazon S3. Each file is sent once, into folders you can browse, and ypuf never deletes anything there. If it keeps failing, falls behind, or a file doesn't make it, your mailbox says so.
- **A way back.** Choose an export or a backup, and ypuf puts back the rentals that are missing, with their leases, rent, receipts, and photos. It never touches what is still there. It also moves everything from one install to another.
- **A demo.** Anyone can look around in made-up rentals without signing up, next to an AI that shows what yours could do. It's at [demo.ypuf.com](https://demo.ypuf.com), and `pnpm demo` runs it on your computer.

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
| `pnpm demo`                                  | Run the demo on your computer        |
| `pnpm check`                                 | Lint, types, tests, and build        |
| `pnpm e2e`                                   | Walk through it in real browsers     |
| `pnpm db:local`                              | Update the database on your computer |
| `pnpm db:remote`                             | Update the hosted database           |
| `pnpm counties`                              | Load what a county says about homes  |
| `pnpm set-limit sam@example.com 10 --remote` | Let one account hold more properties |
| `pnpm waiting --remote`                      | Count who asked to hear from you     |
| `pnpm ship`                                  | Put this version online              |

## Host your own

[docs/self-hosting.md](docs/self-hosting.md) goes through it step by step: your own address, in your own Cloudflare account, with no limits unless you set them.

Sign-in emails go through [Resend](https://resend.com) when you give it a key, with Cloudflare's own email as the backup. The keys to people's backup buckets are encrypted with your `BETTER_AUTH_SECRET`. If you change it, everyone has to connect their bucket again, and turn on notifications again. Those need no account or key of yours: ypuf makes its own.

## How it fits together

Everything ypuf can do is one list of operations in `src/server/operations`. The website and agents both call that list, so permissions, approvals, and the activity log work the same for both. The website is in `src/client`, and what both sides share is in `src/shared`.

`pnpm e2e` presses real buttons in Chrome and in WebKit, which Safari is made of. It opens every page of the demo, so a new page is covered as soon as something links to it. Get the browsers once with `pnpm exec playwright install --only-shell chromium webkit`. GitHub runs it on every change.

What counties say about homes lives in a database of its own (`counties/migrations`). [docs/self-hosting.md](docs/self-hosting.md#property-taxes) says how to fill it. To try the tax pages with homes that don't exist, run `pnpm counties made-up scripts/counties/made-up.example.json --local`, and add a property at one of the addresses in that file.

Instructions for posting on a rental site are plain Markdown files in `playbooks`. To add a site, see [docs/playbooks.md](docs/playbooks.md).

**Every word has two languages.** The English is in the code, marked like `` t`Save` `` or, with a link in it, `` tx`Read ${link}` ``. The Chinese is in `src/shared/zh.ts`, under that English. What the server writes, such as an error or a line of the log, stays English and is translated where it's shown, with `say`. A test fails when something has no Chinese yet. Letters to tenants, the protest packet, ads, and spreadsheets aren't marked, because their readers get English.

## License

[MIT](LICENSE)
