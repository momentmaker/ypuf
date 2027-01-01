# ypuf: your property, unf*ed

An open-source, agent-native app for landlords who manage their own rentals (1 to about 20 properties).
Hosted at ypuf.com, or deployed by anyone to their own Cloudflare account.

**Promise:** everything a property manager does for you, without the property manager.
**Launch market:** Travis and Williamson counties, Texas. Then the rest of Texas, then the US.

## Decisions

| Topic            | Decision                                                                                                              | Why                                                                                                                 |
| ---------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| License          | MIT                                                                                                                   | Owner's choice, and matches their other projects. We take code only from MIT and Apache-2.0 projects                |
| Price            | Free for up to 3 properties. More on request by email, raised by hand. Paid plans later. Users bring their own agent  | Keeps early costs and support small. Storage is the main cost, so each account also gets a storage limit            |
| Limit applies to | The person who created the property. Self-hosters set their own limit, or none                                        | Being invited to someone's cluster never uses up your 3                                                             |
| Kinds of rental  | House, townhouse, condo, manufactured home, duplex, triplex, fourplex, apartments, plus shops, land, and by the night | Owner's request (2026-12-24). Listings and tax comparisons need the real type; Schedule E only asks for a broad one |
| Expense names    | The owner files expenses under their own names. Each name is tied to one Schedule E line                              | Owner's request (2026-12-24). They think in "pool guy", the IRS thinks in line 7                                    |
| Leaving          | One button exports everything: spreadsheets, a complete data file, and every receipt and photo                        | Owner's request. Never blocked by a limit, a bill, or an approval                                                   |
| Backup           | Weekly, to a storage bucket the owner has (R2, B2, S3). We only add to it. Only a person can connect one              | Survives ypuf itself. The owner's choice over Google Drive, which needs Google's approval (2026-12-24)              |
| Name             | "your property, unf*ed" on the landing page and home screen; plain "ypuf" everywhere else                             | Nothing sent to a county, tenant, or accountant swears                                                              |
| Stack            | TypeScript, Hono, React, Vite, D1, R2 on Cloudflare Workers                                                           | Matches OpenProperty and the owner's other Cloudflare projects                                                      |
| Sign-in          | Better Auth, for people and for agents (its MCP plugin)                                                               | One permission system instead of two; it supports D1                                                                |
| Agent access     | Remote MCP server at `/mcp`, stateless `createMcpHandler`, OAuth with dynamic client registration                     | Works with Claude. Third-party guides report it working with Muse, but Meta doesn't document it, so test early      |
| Built-in AI      | Only for reading receipts and labels, and off until each person turns it on. Everything can be done by hand           | Owner's yes (2026-12-24). Users bring their own agent for the rest, so our AI costs stay at cents                   |
| Money            | We record rent. We never move it                                                                                      | Avoids payment processing and its regulation                                                                        |
| Protests         | The owner files. We prepare                                                                                           | Texas requires registration for paid property tax consulting                                                        |
| Design           | Impeccable: `PRODUCT.md` first, then the visual world, then screens                                                   | See "Design" below                                                                                                  |

## Rules that hold in every stage

1. **One operation layer.** The web app and the agent call the same functions. A test fails if an operation exists in one and not the other.
2. **Every query is scoped to a cluster and a role.** Tests try to read across clusters for every operation.
3. **Agents draft, people approve.** Anything that deletes, contacts a tenant, invites someone, or changes access waits for approval on the website, never in the agent's chat.
4. **Everything is logged** with who did it (person or agent), and can be undone where possible.
5. **Text from outside is data, not instructions.** That covers receipts, tenant emails, and listings.
6. **Export and delete work from day one.** A new table or file type ships with its export. A test fails if a table is missing from it.
7. **County data holds property facts only.** We drop owner names and mailing addresses on import.

## Data model (first cut)

`users`, `account_limits`, `clusters`, `memberships` (admin, manager, viewer), `invitations`, `owners` (a person or an LLC), `properties` (one cluster), `property_owners` (shares),
`expenses`, `files`, `approvals`, `activity_log`. An agent has no membership of its own: it acts for the person who connected it and can never do more than that person. Later: `units`, `tenants`, `leases`, `rent_charges`, `payments`, `work_orders`, `protests`, `listings`.

County data lives in one database of its own, kept under 500 MB so it fits Cloudflare's free plan for people who self-host.

## Code we reuse

| Source                                  | License | What we take                                                                                                                                  |
| --------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `clawnify/OpenProperty`                 | MIT     | Rent ledger, bank statement import and matching, late-rent reminders, work orders. Replace its two `@clawnify` packages (no license listed)   |
| `ChallengerA91/tx-property-tax-protest` | MIT     | Texas deadlines, sourced law notes, county filing details, unequal-appraisal and income calculations. Python, so port the logic to TypeScript |

**Never copy or port code from** Rentular or HaVeWa (AGPL-3.0), current MicroRealEstate (non-commercial), or Hearth (no license).
We write roles, agent logins, and email intake ourselves.

Keep original copyright notices and list every source in `NOTICE.md`. Read, not run, as of 2026-12-23: run each project's tests before porting from it.

## What the county data says

Williamson, 2026 protests, from the district's open data on 2026-12-23. "Non-homestead home" means a residential building over
400 sq ft without a homestead exemption: mostly rentals, but also second homes and builder inventory.

|                               | Filed by owner | Filed by an agent |
| ----------------------------- | -------------- | ----------------- |
| Non-homestead homes protested | 2,751          | 21,271            |
| Got a lower value             | 38%            | 67%               |
| Median cut when lowered       | $14,028        | $8,599            |

- At a tax rate of roughly 2%, a typical owner win is worth about $280 a year per house.
- Only 523 of 51,683 non-homestead homes (1%) had the expiring 20% cap holding their value down. The cap is a footnote here, not the pitch.
- 47% of non-homestead homes already protest, nearly all through agents. Our opening is the 38% versus 67% gap.

**Sources**

- Williamson: daily open data API at `data.wcad.org`. Values and addresses `ij43-xknu`, building details `cvyp-ab5t`, exemptions `nbn7-h4pp`, protest results `yfdh-r8zz`.
- Travis: bulk downloads at `traviscad.org/publicinformation` (557 MB fixed-width export plus layout file). Last year's preliminary values were posted March 25. Use the downloads only: the search site says it is not for bulk transfer.
- Neither publishes sale prices, because Texas doesn't require disclosure. Our automatic case is unequal appraisal (Tax Code 41.43(b)(3)). Sales evidence comes from the owner or their agent.

---

## Papers for Texas rentals

Owner (2026-12-25): "we should rewrite all of the documents", with nine PDFs, "make sure they understand the docs are just a guide and they should use their own versions of it that's been reviewed by lawyers and that we hold no responsibility", and "i feel like we can make a library of these". Live on demo.ypuf.com and ypuf.com since 2026-12-25, with migrations 0032 and 0033.

- **The nine PDFs were only a list of topics.** Seven are forms of Texas REALTORS or came out of its software, and most say that only members may use them. One is from eForms. They date from 2005 to 2022. So every sentence here is new, written from the law. A check found no run of seven words in common with any of them, apart from words that the law gives.
- **Nine papers** at `/papers`: application (with how the owner chooses), rental history check, lease (with the flood notice, and the lead paint notice for a home built before 1978), pet agreement, guaranty, move-in condition, renewal, notice to pay rent or vacate, and notice to vacate. The code is in `src/shared/papers/`, one function for each.
- **The law was read on 2026-12-25** on the legislature's site (tcss.legis.texas.gov): Property Code 24, 91, and 92, Government Code 81.101 and 662.003, Business & Commerce Code 3.506, and 40 CFR 745.113. Since January 1, 2026 (S.B. 38), a first late rent takes a notice to pay or vacate, so that one is for all late rent.
- **Why it's allowed:** Government Code 81.101(c) says that offering forms isn't practicing law "if the products clearly and conspicuously state that the products are not a substitute for the advice of an attorney". The website says it beside every paper, and an AI gets it with every paper. The owner decided (2026-12-25) to leave it off the paper itself. Whether the website alone is enough for "the products" to state it is a question for the lawyer. Everyone also reads what the papers are once, and says so, before the first one (`paper_agreements`). New words there need a new `PAPER_TERMS_VERSION`, which asks everyone again.
- **ypuf never states something for the owner.** The boxes about floods and lead start empty.
- **What we left out on purpose:** Social Security numbers and dates of birth, a lien on what tenants own, and questions that fair housing law doesn't like. A lawyer can add the rest.
- Owner (2026-12-25), about "refrigerator, stove, and dishwasher" in an empty lease: "why is this here as static?". So nothing is filled in but what ypuf knows, such as the appliances in the house book. An empty form is empty, with a box to tick for each choice. Only the four things an owner goes by when choosing a tenant start with words, and the page says that they are a start.
- Owner (2026-12-25): saving is apart from printing, because a browser adds the date and the address. `paperPdf` draws the PDF with `@cantoo/pdf-lib` (MIT, the maintained version of `pdf-lib`) and the original font files. Signing uses the same function. It can't draw Chinese letters yet, and says so.
- Owner (2026-12-25): a renewal doesn't need the flood notice again. It can be added for a lease from before 2022 that never had one.
- An empty answer is a line to write on, and only a 0 says that there is none. What ypuf can't read is left off the paper, and the page says so.
- **A second reading against the law (2026-12-25)** found every notice that the law asks for, and nothing void. It did find traps, which are fixed: the 12% cap on late fees is 10% in a building with more than four homes, the deposit is due 30 days after they move out even when the new address comes later, and a payment that went to a fee must not look like unpaid rent.
- **For the lawyer:** is the notice on the website enough? Does the bold part about repairs say enough for 92.056(g)? Is the deposit deadline worded right when the new address comes late? Does the guaranty end where it should when the lease goes on from month to month?
- **The same every time** (owner, 2026-12-25): questions that don't depend on the tenant are marked `isForAll`, and what an owner saves for them is what the next paper of that kind starts with (`usual_answers`, one row for each cluster and paper, in exports, restores, and undo). Never the tenants, the rent, or the dates.
- **A tap on a line leads to its question.** `questionsBehind` finds out which by writing the paper once more with another answer, so a new paper needs no extra work for it.
- The rest isn't saved. What somebody types stays in the tab, and goes when they sign out. Saving a filled-in paper comes with signing.
- Only for rentals in Texas. Read the laws again each September, after a session of the legislature takes effect.

---

## A walk through everything (2026-12-28)

The owner asked for end-to-end testing of every scenario. New landlords with empty accounts, their tenants, applicants, a helper, and an AI went through ypuf in a browser: signing in, rentals, leases, rent, the bank, bills, receipts, tax time, papers signed by everyone, the yard sign, repairs, the sticker, property tax, sharing, backups, being offline, Chinese, phones, and the demo. Real clicks and touches this time, at the place on the screen where somebody would tap.

- **What broke:** with two homes or more, the houses' stacking order leaked out over the question on Home, so its buttons did nothing with a mouse. Earlier checks called a button's click by name, which skips whatever lies on top of it.
- **What the demo hid:** no name yet, one rental, amounts typed without cents, two clusters with the same name.
- **Not tried with a clock:** what waits for days or for an hour of the day, such as reminders after 3 days. Those have automated tests only.

### Three ideas after the walk (2026-12-28)

The owner wanted all three. Built and reviewed on the same day, and live on both sites since then (`0045_part_months.sql`).

The first run on GitHub found one more: a button stayed busy until the National Weather Service answered, up to 6 seconds on a bad day, and "Undo" brought the question back only then. Now only the page about a freeze waits for it, because that says who was told.

- **A browser test on GitHub** (`e2e`, `pnpm e2e`). Playwright is a new development tool, because ordinary tests can't see that one thing lies on top of another. Four walks go through signing in, the first lease, the home screen with three homes, a report from the sticker, and signing a paper. One more follows every link of the demo and looks at each page once. All of it runs on a computer (Chrome) and as an iPhone (WebKit). On its first run it found that the heading of an AI's question lay on top of "Email it" and "No", because the calm home had used the same class name, `ask`.
- **An email when a tenant can't wait.** A report from the sticker about water, heat, power, or safety goes to everyone who manages the place, right away and at any hour. There is no switch, because nobody wants to miss that one. Five an hour per sticker at most.
- **A month that isn't a whole one.** New tenants owe the days of the first month on their first day. Tenants who leave owe the days until then, or until the end of the lease when they leave before it, because without that a lease from the 15th to the 14th would ask for half a month too much. The amount is on the lease (`first_rent_cents`, `last_rent_cents`), so the owner can agree on something else, and books from before stay as they are. Our lease now says that the first part is due on the first day. **For the lawyer:** is that sentence right?

## ypuf in pictures (the owner said "nice i like them all. let's do all 4" on 2026-12-29)

The owner feels that "there is too much text and not enough graphics/icons", and wants it easier to find things. A count on that day: Rentals, Money, Rent, Bills, Papers, and a home's own page had no icons, only arrows. A home's page said up to four times who is late. The empty box led to the settings, but not to repairs or bills.

The owner has a clickable sample of all of it, "ypuf in pictures", on a private page.

| Part              | What changes                                                                                 | Status                                |
| ----------------- | -------------------------------------------------------------------------------------------- | ------------------------------------- |
| 1. Drawn things   | Each page has a thing from the street, with two or three words below it, instead of a row    | On main and the demo since 2026-12-29 |
| 2. One map        | "Everything" shows all pages as their drawings                                               | On main and the demo since 2026-12-29 |
| 3. Front doors    | Money starts with a door for each tenant, with the light on where rent is late               | On main and the demo since 2026-12-29 |
| 4. The open house | A home's page shows its rooms. A lit one needs the owner, and a tap says what for            | On main and the demo since 2026-12-29 |
| 5. Inside pages   | The answer is the title, one picture shows the data, and at most one gold button in each row | On main and the demo since 2026-12-29 |

**Rules**

- A picture never carries meaning alone: every thing has its name, and every lamp has words close by.
- Each fact is on a page once.
- Tables stay for expenses and taxes, where somebody wants to see every number at once.
- Tenants are silhouettes that all look the same. The sample gave them skin and hair, but guessing how a real tenant looks has no place in a landlord's app.
- Bills are an envelope and not the mailbox of the sample, because the mailbox on the street is where receipts wait.
- Applicants have no check marks next to their income or pets, as they had in the sample. It would look like ypuf judges them.
- The owner said "yeah looks" to the inside pages on 2026-12-29, and wants all five parts to go live together.

## Five more pictures (the owner said "let's do all 5 of them" on 2026-12-29)

After the inside pages, these were the places where somebody still lands on a list or a form.

| Part                  | What changes                                                                                      | Status |
| --------------------- | ------------------------------------------------------------------------------------------------- | ------ |
| 1. The sticker page   | A tenant taps a picture of what broke instead of typing, and sees the valve that stops the water  | Built  |
| 2. One tap deeper     | One repair is the van's road from report to fixed. One lease is the tenant's door with its months | Built  |
| 3. Tax time           | One question at a time, while the box for the tax preparer fills up                               | Built  |
| 4. The road ahead     | Bills, leases that end, and the day to protest, in one picture                                    | Built  |
| 5. Seeing it get done | The porch light goes out when rent comes in, and the van drives off after a repair                | Built  |

Status: all five are on main and on demo.ypuf.com since 2026-12-30. They aren't on ypuf.com yet, which needs the owner's OK. They have two migrations: `0046_water_photo` and `0047_tax_answers`.

**Rules**

- What a tenant taps is kept in English (`src/client/broken.ts`), so the owner reads it in their own language whatever the tenant's is.
- The photo of a water shutoff goes to strangers. Like the photos on the yard sign, it only goes out as a smaller copy, which doesn't say where it was taken.
- An answer at tax time belongs to the account, not to a person, and holds as long as the question says the same. Only a person can give one.
- A light or a van shows that something is done, and the words say it, too. With reduced motion, only the words and the end of the picture are there.
- Rows on the rent page stay where they are after "It's paid", so that nobody taps the next one by accident.

## ypuf on a phone (the owner said "yeah do it" on 2026-12-31)

The owner asked for a way to take a receipt's photo right away, and whether ypuf could be an app on iPhone and Android. It already was one since 2026-12-24, only nobody could find that.

| Part                     | What changes                                                                                       | Status                                |
| ------------------------ | -------------------------------------------------------------------------------------------------- | ------------------------------------- |
| The camera button        | "Snap a receipt" opens the camera, and so do the other places for photos                           | On main and the demo since 2026-12-31 |
| 1. An invitation         | After the first receipt on a phone, ypuf offers its icon. Android takes one tap, an iPhone a guide | On main and the demo since 2026-12-31 |
| 2. A few notifications   | Something that can't wait, rent that came in, a signature or a no. Off until somebody turns it on  | On main and the demo since 2026-12-31 |
| 3. A number on the icon  | How many questions the home screen asks. Only on an iPhone, because Android shows a dot            | On main and the demo since 2026-12-31 |
| 4. The basics, no signal | Phone numbers, water valves, and who paid. It keeps records on the phone, so it's a choice         | An idea                               |
| 5. Android extras        | Share a receipt to ypuf from any app, and hold the icon to snap one                                | An idea                               |

The notifications have a migration, `0048_phones.sql`. ypuf.com has none of this yet, which needs the owner's OK.

**Rules**

- **Who hears what.** Something that can't wait: every manager and admin, next to the email. Rent: the same people, except for a person who wrote it down themselves. What their own AI wrote down counts as news. A signature: whoever sent the paper, and not after their own.
- **ypuf doesn't connect to anybody's bank** (owner, 2026-12-31: "we don't want to connect to their bank. the owners can just note it down themselves"). So it only knows about rent once somebody writes it down. Payments from more than a week ago are somebody bringing in records, and stay quiet.
- **No account, no key to set up.** ypuf makes its own key the first time somebody asks (`web-push.ts`), and keeps it sealed with `BETTER_AUTH_SECRET`. After a change of that secret it makes a new one, and everybody has to turn notifications on again.
- **Nobody on the way can read one.** Apple, Google, Mozilla, or Microsoft carries each message, locked for that one browser (RFC 8291). ypuf writes to no other servers. The privacy page says so.
- **On means that the first one got through.** Turning it on sends one right away. If that fails, it stays off and says so, because a switch that is on and does nothing is worse. Google often doesn't know a brand-new browser for its first 3 to 10 seconds and calls it "unsubscribed or expired" (5 of 16 new Chromes on 2026-12-31), so the switch waits and tries again for up to 18 seconds. For the same reason, only a phone that is at least a day old gets forgotten when it's called gone.
- **Only a code from the icon** (owner, 2027-01-01: "for a pwa the sign in needs to be like a code right - it can't be a link?"). An iPhone opens links from an email in Safari, which has a sign-in of its own, and the link and the code are the same one. So whoever tapped the link was signed in there, and the code didn't work in ypuf anymore. In a browser, the email still has both.
- **A sign-in lasts 90 days from the last visit** (owner, 2027-01-01: "do 90 too"), like in pancakemaker. Until then it ended 7 days after signing in, however often somebody came by, because the browser never got the renewed cookie.
- **Each phone by itself.** Signing out turns it off there. A browser that changes its address tells ypuf the next time somebody opens it, and an address that is gone for more than a day gets deleted.
- **A demo sends nothing.** "Show me one" makes an example on the phone itself.

## A calmer ypuf (the owner said "let's do all those 5" on 2026-12-26)

The owner wants to "lessen the burden on the landlord as much as possible and let the software do more work in the bg", and to keep it "simple yet elegant". A tour on that day counted 14 things at once on the home screen, 12 sections on a property's page, and 18 entries in the menu.

Status: the owner liked the clickable sample (it stays on the branch `calm-sample`). Part 1 is live on both sites since 2026-12-26, with two of the extra ideas: alike things are one question, and a house opens up into its own page. The mailbox does, too, because the owner liked that. Parts 2 to 5 are live on both sites since the same day, so all five are done.

| Part              | What changes                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------- |
| 1. Calm home      | One question at a time, with the answer ready. What can wait comes back when it's time            |
| 2. What ypuf does | After three times the same way, it offers to take over. One page has everything it does by itself |
| 3. Answer first   | Each page starts with one sentence. The rest is folded, and each fold says its answer             |
| 4. Short menu     | Home, Rentals, and Money. Every old address still works                                           |
| 5. One box        | Type it, drop it, or take a photo. It says what it understood before it does anything             |

**How each works**

- **When it's time** is a rule for each kind of thing, in one place with tests (`src/shared/when.ts`): rent once it's late, and again 3 days after a reminder. A bill 7 days before it's due, property tax 14. A deposit 14 days before, a hearing 7, a protest 30, a lease that ends 90. A repair that a tenant reports, a signature, an application, and a question from an AI at once. A receipt in the first 3 days, and then only at tax time (January 2 to April 15).
- **Nothing gets lost.** "Six more can wait" opens the whole list, each with the day it comes back. A house whose question can wait is dark.
- **Tomorrow** puts one off until the next day, for that person only (`0043_put_off.sql`, `put_off_needs`). With more than 2 weeks of time it's a week. Something that the law sets a day for can't be put off past that day, only until later today, which moves it to the end of the line.
- **Send the text** still opens the owner's own texting app with the words in it, because ypuf has no phone. By email it goes out right there.
- **What it did** comes from the log, since yesterday. What went in the books by itself can be taken back there.
- **No notifications**, because this is a website (owner, 2026-12-26). Changed on 2026-12-31, see "ypuf on a phone".
- **Habits are rules, not AI:** the same store filed the same way three times, a late tenant reminded with the usual words three times, a bill marked as paid on its day three times. The house rules and the automatic messages move to the same page, with the same limits as before. It never signs, deletes, spends, or writes to a court or a county by itself.
- **Answer first** (live since 2026-12-26): a rental and a lease start with one sentence, then what needs the owner, then folds that say their answers (`src/client/answers.ts`, `Fold`). A rental went from 12 sections to 7 folds. The pages that are lists, such as rent, repairs, and bills, get their sentence with part 4, because that puts them together.
- **The box** knows names, rentals, amounts, and a few dozen words. What it doesn't understand becomes a search. A photo goes to receipt reading if the owner turned that on, and a bank's file to the bank page.
- **Many rentals:** the one with the question stands in front, and the rest sleep on the hill, as today.

### Part 2: what ypuf does (live since 2026-12-26, `0044_habits.sql`)

One page, `/by-itself`, says everything that ypuf does without asking, each with a switch and the last time it did it. `/rules` leads there, too.

- **Switches for each group of rentals** (`house_rules`): writes to tenants who are late, tells them who comes for a repair, warns them about a freeze, and reminds whoever hasn't signed (new, on unless somebody turns it off). Each saves right away. What an AI may do, and the notes for it, stay on the page as they were.
- **Switches for one thing**: a bill that writes itself down on its day (`pays_itself`), and a store whose receipts file themselves (new, `habits`).
- **Switches for the person**: the Monday email, reading receipts, and the weekly backup.
- **Always on**, in one sentence without switches: the next bill on the list, each year's property tax with a guess, and a signed lease in the records.
- **Offers** are questions on the street (`kind: 'offer'`), after three times the same way within a year. A no is remembered, and it never asks again. Only people can answer, not an AI.
  - _A bill_ that comes again and again: its last three were paid within 2 days of their due date, all with the amount on the bill, and the next one isn't due yet. A yes sets `pays_itself`. It says that ypuf writes it down and never moves money.
  - _Late tenants_: the owner sent the usual reminder three times. A yes turns on the emails, after as many days as the owner usually waited (the middle one of the three). Only when a tenant has an email address.
  - _A store_: its last three receipts have the same tax line, name, and property. Only when receipt reading is on. Never for improvements or loan principal, because those count for years or not at all, and not for a store with a bill that comes again, because each receipt may be for that one.
- **Filing a receipt by itself** (hourly): only when Claude read the store, day, and amount without a doubt, the kind of cost and the address fit, the amount is at most twice the largest so far, and nothing like it is in the books. No bill from that store or over that amount is open, either. Everything else stays in the mailbox. ypuf looks at each receipt once, an hour after it came (`seen_receipts`), so one that somebody took back stays there, whichever way they did that (the trigger `files_taken_back`). Each one is in the log and can be undone. Taking back a bill that wrote itself down also puts the bill back on the owner's list.

### Part 4: a short menu (live since 2026-12-26, no migration)

The menu has Home, Rentals, and Money. Search, adding an expense, and "More" stay as they are until part 5 puts them into one box.

- **Rentals** (`/properties`) starts with one sentence ("All 6 homes are rented." or "Marcus and Priya are late, and 1 of 6 homes is empty."). Then each house as it stands on the street, with its own sentence from `rentalSentence`. A lit window means it needs the owner. Below are rows that lead on and say their answers: Repairs, For rent, Papers, Photos and files, and Hard freezes in winter.
- **Money** (`/money`) starts with one sentence about this month ("$8,220 of $10,415 is in for December."). Then rows that lead on: Rent, Bills, Expenses, What each one makes, Spent on each (the table that was on `/properties`, now `/spending`), Property tax, Tax time, and From your bank.
- **Every old address still works.** `/properties?year=2025` goes to `/spending?year=2025`. Each page under Rentals or Money has a way back to it, and the menu shows which of the two somebody is in.
- **The answers** are functions with tests in `src/client/answers.ts`, like in part 3. A row whose answer isn't there yet still leads on.
- "More" keeps what belongs to neither: the week, the year, what ypuf does, what an AI did, and settings.
- **Decided along the way:** a row and its page have the same name, so Listings is now "For rent" and Files is "Photos and files". A lease leads back to its rental. With more than eight rentals in a group, six show at first, so the rows below stay close. A link can say in its state where its page goes back to (`backTo`), such as Rent for a lease that somebody opened there.

### Part 5: one box (live since 2026-12-26, no migration)

One button in the top bar, "Add or find anything", and the fourth tab on a phone. It replaces the search icon, "Add expense", and "More". Rules only, in the browser, so nothing that somebody types goes to an AI.

- **It knows the owner's own books:** tenants, rentals, units, open bills, stores, and their names for costs. "Marcus paid 1450", "84.12 Home Depot, Cedar", "The sink leaks in Unit B", "Elena moved out", "HOA paid", and "Water 84 due January 5", in English or Chinese (`src/client/box/`).
- **It says what it understood** before it does anything, with what follows from it ("$745 stays open."). Enter goes to the button, and only the button does it. After that a note says what's in the books, with Undo.
- **It asks for what's missing**, such as which rental or what for, and nothing else. A bill that's on the list already gets its amount, instead of a twin. When words can mean two things, the other one is below ("Or").
- **Everything else is a search**, while somebody types. What's already in the books shows below something new, too, so nobody adds it twice. Pages have names as well: "settings" opens the settings.
- **Files:** a receipt goes to the mailbox, a lease to the page that reads leases (which says what happens to it before it goes anywhere), and a bank's file to the bank page. A file that somebody drops on a page without a place for files opens the box.
- **Every old address still works.** `/search` has everything that a search finds, and `/more` is still a page, only without a place in the menu. What was on it stands in the empty box.
- **It only writes down what it understood word for word** when that changes what a tenant owes: a payment, or a move. The first version listed what not to take for rent, and three reviews kept finding another sentence. Now a small grammar (`shape.ts`) says what such a sentence is made of, in its order, and everything else is a search. A move needs everybody on the lease, too, because "Lee moved out" doesn't end it for Dana.
- **It doesn't guess about money that nobody spent.** A deposit, a late fee, a refund, or "Marcus owes 1450" finds the tenant's page, which has a place for each.
- Somebody who can only look at the rentals gets "Find anything".

---

## After signing: five ideas the owner likes

Owner (2026-12-25): "ooo i like them all". In this order, after signing.

1. **Read my old lease.** Live on both sites since 2026-12-25. On the new-lease page, a PDF or photos of the pages fill in the tenants, dates, rent, days of grace, deposit, and notes (`src/server/lease-reader.ts`), with the page of each answer.
   - **The yes is for one lease.** Picking the file is the yes, and it says first that the whole lease goes to Claude. A yes for receipts doesn't cover it. It counts with the receipts (`0037_lease_reading.sql`).
   - **Private numbers:** Claude is told to leave out IDs, birthdays, bank numbers, and children's names. ypuf also drops any note with a long number. Nothing is stored before the owner adds the lease, neither the file nor the answer, so a lease that somebody only tried leaves nothing behind.
   - **Pictures of the pages:** the browser draws each page (up to 30) and sends only that. So a locked PDF, a form with typed-in fields, and a huge scan all work the same way, and nobody has to unlock anything. On made-up leases, pictures were read as well as the PDF itself.
   - **What the lease says twice:** ypuf itself compares the rent in digits and in words, and the length of the term with its dates.
   - **Tried on made-up leases:** seven pages with an addendum that changes the rent, a crooked scan and photos of it, a locked PDF, a form filled in by hand, one in Spanish, and one that contradicts itself. All fields were right. Not tried on a real lease, because that would send a tenant's details to Claude, so the owner has to ask for it.
2. **The law changed.** Built 2026-12-25. `.github/workflows/laws.yml` runs on the 2nd of each month and needs no key. It compares Property Code chapters 24, 91, and 92, and the sections of other codes that ypuf names, with the text in `laws/` (`pnpm laws check`). A change opens an issue with the old and new words and the files that name the section. After reading it, `pnpm laws save` keeps the new text. No AI, no cost.
   - **Sources:** tcss.legis.texas.gov, where the legislature's own site gets its text, and the day of the last change from ecfr.gov, whose robots.txt asks programs not to take the text.
   - **Tried on GitHub (2026-12-25):** the first run was refused by the legislature's server, and the second went through. Now it asks for one file after the other, and tries again up to three times.
   - **What it can't see:** court rulings, city rules, and the federal laws themselves (15 USC 1681m, 42 USC 3604), only the rules under them.
   - A test (`test/laws.test.ts`) fails when ypuf names or links to a section that nobody watches.
3. **Move-in day in one go.** The owner said yes on 2026-12-25, and "the tenant don't need some stuff i feel like. no need to overwhelm them". So the tenant gets two things in all: one paper to sign, and one look at the photos. Everything else is on the owner's list. Status: live on both sites since 2026-12-25, `0038_move_in.sql`.
   - **One paper instead of one link for several.** Saying yes to pets in the lease puts the pet agreement into it, like the flood notice and the lead page. One email, one thing to read, one signature on every line, one PDF. The pet agreement stays a paper of its own for a pet that comes later.
   - **A "Moving in" list on the lease**, for the owner only: lease signed, lead booklet handed over (homes from before 1978, or when nobody knows), deposit, first rent, locks, smoke alarms, walk-through, keys. It leaves out what this tenant doesn't need, and ticks off what ypuf knows. Everything can be ticked by hand, too, because some of it happens on paper (`check_move_in`). It shows from the day the lease is typed in until 30 days after it starts, and never for a renewal or a tenant who lived there before ypuf.
   - **The walk-through, signed.** The notes and photos of each room go out as one page (`send_walk_through`). The tenant looks, writes down what's missing if anything is, and signs. Then the owner, with one signature for all landlords. Everyone gets the PDF with the photos in it.
   - **Photos on a paper** are the same files as on the lease page. Each is made smaller once for the PDF (`paper/<id>`, 800 pixels). Up to 80 fit. A photo that can't be opened stops the paper from going out. One that the owner deletes in the meantime stays stored until the paper is over, so the signed PDF has all of them.
   - What was handed over ("2 keys and 1 garage remote") stays on the lease after the list is gone, and goes along with a renewal, for the day it comes back.
   - What the tenant added stands under their name, and whoever signs after them sees it.
   - Not now: a guarantor who signs on a screen, and photos that a tenant adds.
4. **Apply from the yard sign.** Live on both sites since 2026-12-25, `0039_applying.sql`.
   - **One sign for each property, for good** (`yard_signs`). The plan was one for each unit, but the sign stands in the yard, so it shows every unit that's for rent there. The code has 7 letters and numbers, short enough to type. It isn't a secret.
   - **It follows the ad**, and not whether someone lives there (`take_applications`, `is_open` on a listing). When no ad is up, it says that the home isn't for rent now, never why, and the same for a code that never was. One ad for each place at a time.
   - **When it's ready** is a guess, shown as "Around February 25" (`is_guess`): two weeks after the lease ends, until the owner types another day.
   - **The owner's own rules first.** Property Code 92.3515 wants them in writing before anyone applies. They come from the usual answers for the application paper, and every application keeps them the way they were (`terms_json`). An ad with wording against fair housing rules can't go on the sign.
   - **The applicant's side is short** (owner: "no need to overwhelm them"): who they are, where they live, what they make, who comes along, and a typed name. What they type stays in their tab until they send it. The earlier home is only asked when they moved in the last 2 years.
   - **Adults who apply together** each do their own part, and don't see each other's. The first one passes the links on, so ypuf never writes to an address that a stranger typed for somebody else. The others' links are worked out from the first one's, so none is stored. Once somebody is done, their part gets a new link, because the first one still has the old one.
   - **The line** goes by who finished first. Each has 7 days for an answer (92.352(a)), counted from the last of them. A no to one is a no to all (92.352(b)). ypuf shows who came before, and doesn't stop the owner.
   - **What they sign is what they read.** The form sends along the rent and the rules that it showed. If the owner changed them in the meantime, nothing is signed, and the form asks them to look again.
   - **A new line each time** (`round`): it starts when an ad goes back on the sign, so last year's yes doesn't count this year. Whoever applied in the 14 days before that and still waits comes along. So does a group that isn't done yet, for as long as its links work (90 days). The home screen reminds the owner for the same 14 days, twice what the law gives them.
   - **Only managers and admins** read applications, also in an export, on the home screen, and in what an AI asks. An accountant who may look at the books can't.
   - **What the owner checks**, the same for everybody: ID (looked at, no copy), proof of income, a talk with the landlord, and the screening report. SmartMove asks for the Social Security number itself. ypuf has no place for one.
   - **A yes** takes the ad off the sign, and a new lease starts with their names, emails, and rent. **A no** names the point it came down to. When a report played a part, it has what 15 USC 1681m(a) asks for, and only the person it's about gets that. "Somebody came before you" is only offered when it's true. The page says to call them, too, because 92.353 goes by calls and mailed letters.
   - **SmartMove's address** for that letter is from its own form and the CFPB's list (2026-12-25). An owner who uses another company types theirs.
   - **2 years:** then ypuf deletes the application, and what an AI asked about it. The log stays, so it never names who applied. That's how long somebody can sue over fair housing (42 USC 3613(a)). An ad that people applied with can't be deleted before that, only closed.
   - An AI can read applications and tick off what the owner did. Putting an ad on the sign and answering wait for a person's yes. It's told never to judge or rank people.
   - Photos on the sign's page are always the smaller copies, because the original can say where and with which phone it was taken.
   - Not now: reminders for somebody who hasn't done their part, applications outside Texas, a fee paid online.
5. **The proof folder.** One PDF for the judge. Built 2026-12-25, live on both sites since 2026-12-26. `0040_notices.sql`.
   - **A record of each notice** (`notices`): every word of the one that ypuf wrote, when they got it, how, who gave it to them, and photos of it. A notice from a lawyer can be noted, too. The four ways are the ones in Property Code 24.005(f-3), and the ways that don't count by themselves get a warning.
   - **When a notice is over** is decided in one place (`src/server/operations/notice-rows.ts`), for the lease page and the folder: once the rent it was about is paid, counted over all of their leases, or once the owner renewed the lease after noting it.
   - **The page** (`/leases/:id/proof`): what the case is about (they don't pay, they have to leave, the deposit), what goes in, what's missing, and the answers for the court's form. On the lease page it only shows up when something goes wrong.
   - **Rent alone.** An eviction case can't ask for late fees, so the history counts rent by itself, over all renewals, and whatever they paid counts for the rent first (`src/shared/rent-history.ts`). So the sum never says more than they owe. Fees stand apart.
   - **No opinion in it.** It says what the records say, in order of date, and never who is right. A letter that the PDF can't show becomes [?], and a file that can't be opened is named, because a gap that nobody sees looks like tampering.
   - **The browser makes the PDF** (`src/client/proof.ts`, `src/shared/papers/bind.ts`), so no copy of it stays anywhere. Somebody else's page gets a little longer at the bottom for its number, so nothing on it is covered. A PDF that can't go into another one goes in as pictures of its pages.
   - **What the court asks** is from [Rule 510.6 of the Texas Rules of Civil Procedure](https://www.jp.hctx.net/files/TEXAS%20RULES%20OF%20CIVIL%20PROCEDURE%201.1.26.pdf), in force since January 1, 2026: when and how they got the notice, the rent due and unpaid on the day of filing, and whether they were late before the month of the notice. The petition names every tenant, asks for up to $20,000 of rent, and is served with its papers. What to bring is from [Travis County's information sheet](https://www.traviscountytx.gov/images/justices_of_peace/Doc/JP5/Civil_Forms/Filing_an_Eviction_Information_Sheet_Eff_Jan_2026.pdf). For a deposit, the landlord has to show why they kept something (Property Code 92.109).
   - The monthly law check reads the Property Code, and not the court rules. Read Rule 510 again each January.

---

## Signing, right in ypuf (the owner said yes on 2026-12-25)

Owner (2026-12-25): asked about bringing in SignuDoc so that owners and tenants can sign on the site, maybe at sign.ypuf.com, then "should we do it with vercel/postgres or integrate natively to ours then?". Natively: one login, one place for the records, one backup, nothing more to host or pay for, and people who host ypuf themselves get it, too.

**What happens**

1. The owner picks the new rent and taps "Send it to sign". They see the exact page first.
2. Each tenant gets an email with a link of their own. No account. They read the page, agree to sign on a screen, type their name, and draw it with a finger. Or they say no, with a reason.
3. The owner signs last, so nothing is final until they do.
4. ypuf makes the signed PDF, emails everyone a copy, files it with the lease, and starts the new term with `renew_lease`. Nobody types anything twice.

| Slice               | What                                                                                               | Migration                    |
| ------------------- | -------------------------------------------------------------------------------------------------- | ---------------------------- |
| 1. Renewals         | All of the above, for a one-page renewal that ypuf writes                                          | `0034_signing.sql`           |
| 2. Your own papers  | Any PDF, such as a lawyer's lease. Boxes for names, dates, rent, text, and signatures, placed once | `0035_own_papers.sql`        |
| 3. The move-in walk | Both sign the photos and notes of each room, on the way in and on the way out                      | `0038_move_in.sql`           |
| 4. Lead paint       | EPA's booklet goes along with the lease, and ypuf says how long the signed page has to stay        | `0041_signing_reminders.sql` |
| 5. Reminders        | One after 3 days, and a word on the owner's home screen after 5                                    | `0041_signing_reminders.sql` |

**How it's built**

- Pages at `/sign/:token` in the same app, not at a subdomain: tenants see a name they know, and nobody who hosts ypuf needs a second address. The link works for 30 days, only its hash is stored, and the same answer comes back for a wrong link and an old one, like the stickers.
- Opening a link never counts for anything, because email programs open links by themselves. Only a tap does.
- Two tables: `signings` (the paper, word for word, as it went out) and `signers` (who, when, and what they drew or typed). They come with the export, the restore, and demo data, like every table. A paper that was still out comes back from a backup as taken back, because anyone can edit that file.
- The signed PDF gets a last page: who signed, when, from which address on the internet, and the fingerprint of the paper. Everyone has the same copy in their email. The privacy policy says what we keep.
- Left out, because the copies that everyone has say more than our word: a history where each entry holds the hash of the one before, and a page that checks a file.
- The link ends with the offer. When the renewal says "signed by January 13", nobody can sign it on January 14.
- Nobody can write on a screen, so a paper only goes out when every place is filled in.
- Every hour ypuf goes back to what went wrong after a signature: a PDF that couldn't be drawn, a co-owner who never got the link, a copy that didn't go out (for 3 days, because that's how long a landlord has to hand it over).
- When whoever sent a paper leaves, another manager takes their place.
- Built for the three papers that both sides sign: the renewal, the pet agreement, and the lease (`SIGNABLE`). The walk-through has its own way out (`send_walk_through`), and the guaranty isn't signed on a screen yet.
- No certificate seal for now. One that ypuf signs by itself shows up as "unknown" in PDF readers, and that scares people more than it helps.
- Nothing can be edited once it's sent. Changing it takes it back and starts over.
- An AI can prepare a paper and say who hasn't signed. Sending waits for a person's yes, and signing is only for a person. `renew_lease` runs as the owner, because their signature was the yes.
- The page speaks the tenant's language. The paper itself stays in English, so that there is only one version.

**The walk-through on the way out** (slice 3, the other half). Live on both sites since 2026-12-26. `0042_new_address.sql`.

- `send_walk_through` with `moment: out`, once the move-out is on the lease. The paper (`moveOutPaper`, kept as `walk_out`) has the rooms with something from the last day, each next to the first day. When nobody looked at the rooms on the first day, it only has the last one.
- **It says nothing about who pays**, in the paper and in the email, so signing it isn't a trap. What a tenant sees differently stands under their name, and the landlord signs after that.
- **Where the deposit goes.** Property Code 92.107: nobody has to send a deposit back before the tenant gives a new address in writing. So the signing page asks for it, when there is a deposit and nobody knows the address yet. Each tenant gets asked, because they may not go to the same place. What they wrote stays with their signature (`signers.new_address`), and the lease shows it with their names, unless the owner typed an address there. It goes by their place on the lease, because an owner can correct a name, and only counts for the move-out it was given for. It never goes on the paper itself or into the proof folder, because the other tenants get that, and people who lived together don't always want each other to know.
- **After a renewal**, the photos and notes from the first day stay on the first lease, and every later one shows them (`TENANCY_OF`). Before this, the newest lease said that there were none. A note can only be changed on its own lease.
- What the tenants wrote when they signed on the way in stands on this paper, too. Without it, they would sign the opposite of what they said on the first day.
- Up to 80 photos from each day. On a paper to sign, a photo is 800 pixels wide (`paper/<id>`), about 75 KB, so that both days fit into an email. The proof folder and the ad keep the ones with 1,000 (`print/<id>`).
- The proof folder has it by itself for a deposit case. The rooms on both days come from one place now (`src/server/operations/rooms.ts`).

**Reminders and the booklet** (slices 4 and 5). Live on both sites since 2026-12-26.

- **One reminder for each person**, 3 days after their link went out, between 9 in the morning and 6 in the evening in Texas. It has a link of its own, and the first one keeps working, because they may have that page open. When the owner sends the paper to another address, both old links stop, and the new address can get a reminder, too. An email that doesn't go out is tried again every hour for 3 days.
- After 5 days it's on the owner's home screen ("Mia Torres hasn't signed the lease yet"). A call works better than a second email.
- `list_signings` says who hasn't signed and whom ypuf reminded, so an owner's AI can answer that.
- **EPA's booklet** goes along with a lease when the home is from before 1978, or when nobody knows (`src/shared/lead.ts`). That's ypuf's own lease, and a PDF of the owner's that they called a lease. For another name, the page asks whether it is one. A renewal doesn't need it (40 CFR 745.101(d)). It's attached to the email and opens on the page where they sign. They have to open it there once before they can sign.
- Why open it: EPA's [fact sheet](https://www.epa.gov/system/files/documents/2024-09/lead-disclosure-rule-fact-sheet.pdf) allows sending it electronically when the tenants know that they can have paper, how to change their mind, and how to keep it, and when they show that they can open it (15 USC 7001). The other points are in what they agree to (`consentPoints`).
- The signed PDF says on its last page which edition went along. The "Moving in" list ticks the booklet off by itself.
- The file is the [2026 edition](https://www.epa.gov/lead/protect-your-family-lead-your-home-real-estate-disclosure), exactly as EPA made it. It's in the public domain. The monthly law check looks at EPA's page and opens an issue when there is a new one. Then: add the file to `public/lead`, change `LEAD_BOOKLET`, keep the old file for papers that went out with it, and run `pnpm laws save`.
- **3 years** (40 CFR 745.113(c)): when somebody deletes a signed lease that needed the booklet, ypuf says so, and before a person lets an AI delete one. It doesn't stop them, because they may have a copy elsewhere. When ypuf doesn't know the first day of the lease, it says so for a year longer.

**Your own papers** (owner, 2026-12-25: "should we allow them to add their own text on the form like how signudoc does it? and then e-sign it?", and "save like a template setting they use all the time"). Slice 2, `0035_own_papers.sql`:

- `own_papers` has the PDF and its boxes. A box is a place on a page, in ten-thousandths of what shows, and what goes in it: something that ypuf knows, something the owner types each time, a tick, a signature, initials, or the date signed.
- ypuf suggests the first boxes from the PDF's own form fields, its empty lines (typed or drawn), and its small squares (`src/client/suggest-boxes.ts`). A scan has none of those, so there the owner places everything. Tried on a real lease from 2019 (2026-12-25): some PDFs draw their words without saying which letters they are, so nobody can read them. There ypuf still finds the empty lines and the row for initials, says that it can't read the words, and leaves the rest to the owner. It also says when a PDF looks signed already.
- Everything is filled in before it goes out, and that PDF is what everyone reads (`signings.sent_file_id`), with who signs where (`marks_json`). At the end, the signatures go on that same file, and the copy without them goes away, so that nothing takes up room that the owner can't see. One that an AI took back stays until its time is up, because the owner can undo that. Whoever has no box signs on a page behind it.
- Nobody can sign before the PDF has opened on their screen. An answer that is too long for its box stops the paper from going out, instead of being cut off.
- What was typed in the PDF's own form fields before stays, and hidden fields stay out.
- PDFs that are locked against changes work, because every reader opens them with an empty password. The owner gets told to make sure that they may use it. One that needs a real password is refused. So are ones over 10 MB or 80 pages.
- `pdfjs-dist` (Apache-2.0) shows the pages. The security policy allows no WebAssembly, so it uses its slower decoders for scans, from `/pdfjs/`.
- No renewal goes into the records from one of these, because ypuf can't tell what the PDF says.
- Not yet: boxes that a tenant fills in, and reading a scan.

**From SignuDoc** (github.com/nyllon-software/SignuDoc, MIT): the words that explain signing on a screen, the chained history, and what goes on the last page. We read it for ideas and copied nothing, so `NOTICE.md` doesn't list it. The rest is a Next.js app for Vercel and Postgres, about 94,000 lines, and stays there.

**Tried on 2026-12-25:** `pdf-lib` in Cloudflare's own runtime adds a signature page with a drawn signature to a 16-page PDF in about 40 ms, with English and Chinese names. That's more than the 10 ms of Cloudflare's free plan, so people who host ypuf for free need the paid plan to sign. It adds about 1.3 MB of code, loaded only when a paper is finished. Its last release was in 2021, so compare the maintained fork (`@cantoo/pdf-lib`) before choosing.

**What the law says** (we're not lawyers, and a Texas lawyer should read our words before strangers use them)

- A signature on a screen counts in Texas when both sides agree to do it that way (Business & Commerce Code 322). So the tenant's yes comes first, and paper is always offered.
- The tenant has to get a copy within three business days after the last signature (Property Code 92.024). Email counts when they emailed about the lease before.
- Notices of eviction or default for somebody's home aren't covered by the federal law on electronic signatures (15 USC 7003(b)). ypuf doesn't offer to sign those.
- The two notices are never for signing on a screen. They get printed and delivered.

**Decided (2026-12-25):** ypuf writes the renewal page, and the link goes by email only. The renewal is one of the papers above, so signing starts from there.

**Slice 1 is live on both sites (2026-12-25).** A whole renewal was signed on demo.ypuf.com right after, with two tenants on a phone and the owner last. Still to try: a real email with the PDF attached, which only goes out on ypuf.com.

**Slice 2 is live on both sites (2026-12-25).** A PDF with boxes was filled in, sent, and signed by three people on demo.ypuf.com right after.

---

## Photos

Owner, 2026-12-25: "it should be almost like a gallery to view photos", with a way to rename and delete files. Live on both sites the same day.

- Photos are a wall of pictures wherever a home, a repair, or a lease has some. One tap opens a full-screen viewer to swipe through, with Rename and Delete below the photo.
- `/api/files/:id/small` makes a small version once, keeps it beside the photo in storage (`small/<id>`), and deletes it with the photo. Cloudflare makes 5,000 a month for free, and reading receipts needs those, too.

**Then** (owner, 2026-12-25: "yeah i like those", and "we should trim/optimize the files too? like photos?"), migration `0036_files.sql`:

| Slice            | What                                                                                                                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Lighter       | The browser redraws a photo at 2,560 pixels at most before it sends it. The day it was taken stays, and the place goes. PDFs are never touched, because that would break a signed one |
| 2. Deleted       | A deleted file waits 30 days, with Undo right away. It goes sooner only when its owner needs the room or deletes it for good                                                          |
| 3. Several       | Pick many at once to delete, download, or move                                                                                                                                        |
| 4. Drag and drop | Photos, PDFs, or a whole folder onto a property or the Files page                                                                                                                     |

- A deleted file moves to its own table, `trashed_files`, so that no list, count, or export has to remember to leave it out.
- All four are live on both sites since 2026-12-25. So is a receipt that goes along with a new expense, which the owner looked for and didn't find. It waits on the device like the ones for the mailbox, so no signal or a closed page can't lose it.
- The day a photo was taken comes from the photo itself (Exif). It can be changed by anyone with the right program, so ypuf shows it next to the day it was added, never instead of it.

---

## The house book, the new rent, and what each house makes

Owner (2026-12-24): "great anything else you can dream up that will make our app even more awesome?", then "i like 1-3", and "ok i just added the rentcast api key in .env - we can start all of them". Live on demo.ypuf.com and ypuf.com since 2026-12-25, with migrations 0030 and 0031. The RentCast key is on ypuf.com only.

| Slice               | What                                                                                                          | Migration            | Status |
| ------------------- | ------------------------------------------------------------------------------------------------------------- | -------------------- | ------ |
| What each one makes | Rent minus everything, a month, for each rental. Empty weeks, and how much the loan shrank                    |                      | Live   |
| House book          | What's in each house, how old it is, and until when it's under warranty. Claude reads the label from a photo  | `0030_equipment.sql` | Live   |
| The new rent        | One page before a lease ends: what others ask nearby, what went up, what an empty month costs, and the letter | `0031_rents.sql`     | Live   |

**How it works**

- **What each one makes:** `get_earnings`, by when money moved. The current year counts the months so far. Property tax that a lender pays out of escrow counts once. What isn't in the books yet, such as insurance, is named.
- **House book:** a repair finds its thing by the kind of work or by the words in its title, so nobody has to link them. How long things last comes from InterNACHI's chart, and 10 years for smoke alarms from NFPA. Reading a label uses the same yes, key, and monthly limit as receipts. It takes only a printed date: Claude worked one out from a serial number and was six years off.
- **The new rent:** similar homes come from RentCast when the owner taps for them, never by themselves. It gets the address, kind, rooms, and size, and no names. Each answer is kept for 30 days. Its free plan charges for the 51st request in a billing month without asking, so ypuf stops at 45 in any 31 days for everyone together.
- These are asking rents. How long a home was listed says whether the price worked.
- RentCast's own example address answered 403 on 2026-12-24, because the owner's key had no plan yet. Since 2026-12-25, `rentcast.ts` is checked against the sample answers in RentCast's own Postman collection (github.com/RentCast/api-resources), which costs no request. RentCast has no test server. With the plan on, one real request for their example address on 2026-12-25 gave 20 homes, and all were read right. Some ads there had been up for years, so days past 365 don't count.
- Owner (2026-12-25): the demo must never use up requests, and nobody should ever pay for the 51st. The demo never asks, even with a key, and 45 in any 31 days leaves 5 to spare. The key is not in `.dev.vars`, because the local app keeps its own count.
- Owner (2026-12-25): only look rents up when a lease is about to end and isn't renewed, and have a prompt for the owner's AI once the lookups are used up. So a look opens 90 days before the end, the same day the reminder does. A lease from month to month has no end, so it can be looked up any time. The AI answers in its own chat: nothing it finds is saved to the page.
- The demo's bills all came before the 19th of a month, so its week had no spending from the 25th to the 4th, and a test failed on those days. One bill is now always five days old.
- The government's rents by ZIP code are in `public/rents/`, from HUD's open data service (`pnpm rents`). HUD's own website turns scripts away, so we don't use it. They need no key, so every ypuf has them.

---

## Five things from pancakemaker

Owner (2026-12-24): "anything else you think we can take away from ../pancakemaker that would be awesome to have here?", then "ok yeah let's all of them". Live on both sites since 2026-12-24.

| Slice        | What                                                                                                         | Status |
| ------------ | ------------------------------------------------------------------------------------------------------------ | ------ |
| Tax pack     | One ZIP for a tax year: a page to open first, the worksheet, every expense, rent received, and every receipt | Live   |
| On the phone | An icon on the home screen, and receipts that wait on the phone when there is no signal                      | Live   |
| What went up | A repeating bill that costs more than last time says so, and what next year will cost                        | Live   |
| Search       | One box for expenses, tenants, vendors, repairs, bills, and papers                                           | Live   |
| Undo for AI  | Take back what an AI did, one change or a whole visit, and keep what a person changed since                  | Live   |

**How it works**

- **Tax pack:** `/api/tax-pack/:cluster/:year`, always in English. Its page has no scripts, loads nothing, and names what is missing instead of leaving it out.
- **Phone:** each receipt is saved in the browser first (`outbox.ts`) and sent from there, because a photo taken in the browser isn't in the phone's library. An upload link works once, so a lost answer can't leave two. `public/sw.js` keeps the empty page and its scripts, never anything from `/api`.
- **What went up:** by what was really paid. A monthly bill has to be steady for three payments first, so water bills stay quiet. When a yearly bill is new, last year's payment comes from the expenses, if only one fits.
- **Search:** no patterns, because D1 refuses long ones. The words stay out of the address and so out of the logs.
- **Undo:** while an agent's change runs, triggers note each row before and after, in the same transaction (`0028_undo.sql`). `planUndo` puts them back, newest first, and keeps whatever somebody changed or built on. Only for what an agent did without asking. A test makes every such change, takes it back, and compares the whole cluster.
- A migration that adds a column needs new triggers for that table: `node scripts/undo-triggers.ts <table>`. A test says so.

Left out: purchase reviews, the pancake chart, keyboard shortcuts, and currencies. They wouldn't help a landlord much.

---

## Done: receipts that fill themselves in

Owner (2026-12-24): "are our receipts auto-recognized when scanning like how ../pancakemaker does it?", then "sure let's do it". Live on 2026-12-24, with one key that covers everyone on ypuf.com.

| Slice    | What                                                                                                           | Migration                  | Status                                 |
| -------- | -------------------------------------------------------------------------------------------------------------- | -------------------------- | -------------------------------------- |
| Reading  | `read_receipt` sends one receipt to Claude Haiku 5.5 and keeps what it says with the file                      | `0027_receipt_reading.sql` | Live                                   |
| Form     | The mailbox fills in what nobody typed yet, marks what was hard to read, and picks the rental                  |                            | Live                                   |
| Real key | Claude read six made-up receipts and a PDF right on 2026-12-24. No paper receipt yet, and no iPhone HEIC photo |                            | Live. Waiting for a first real receipt |

**How it works**

- Off until a person says yes, because it sends receipts to Anthropic. Whoever has the mailbox open has said yes, and a receipt that someone else added stays when that person said no. The question comes up once, in the mailbox, when there is a receipt. Settings has it for later.
- What is sent: the file, today's date, and the same instructions for everyone. No names, no addresses, no list of rentals. The address on the receipt is compared with the owner's rentals in the browser.
- Cloudflare Images shrinks a photo, turns it upright, and drops where it was taken. Its docs say it takes iPhone HEIC photos, too, which Claude doesn't. Not tried yet.
- The receipt on the screen is read first, then the one after it. The result stays in `files.read_json`, so it isn't sent again. Two devices at the same moment can still pay twice. It isn't exported, because the receipt says it better.
- For a store that always went on one tax line, that line wins. Otherwise it's what was bought. When the two disagree, the form says so.
- 100 a month for each person, counted in one statement so that many at once can't get past it. An outage or a PDF that is too long doesn't count.
- Agents can't use it, because they can look at the file themselves. They do see what it found.
- High effort, because pancakemaker's test with 41 real receipts missed more totals with less.

---

## Done: restoring a backup

Owner (2026-12-24): "great let's do that. yeah we can use backblaze", when asked about loading a backup back into ypuf.

| Slice   | What                                                                                                           | Migration                | Status   |
| ------- | -------------------------------------------------------------------------------------------------------------- | ------------------------ | -------- |
| Records | `look_at_backup` says what is missing, and `restore_backup` puts it back. One page, Settings, Restore a backup |                          | Complete |
| Files   | They come one at a time, from the ZIP, a folder, or the owner's bucket, and can come later                     | `0026_files_to_come.sql` | Complete |

**How it works**

- What is in ypuf now always wins. While a cluster is there, only whole rentals that are missing from it come back. When the cluster is gone, all of it does. So nothing is overwritten or doubled, and restoring twice does nothing. To take a rental back to an older day, the owner deletes it first.
- Records keep their ids, so links in old emails work again and the weekly backup doesn't send the same files twice. Where an id belongs to someone else by now, such as a former partner who restored the same rentals first, the person gets an id of their own, and always the same one.
- The browser opens the ZIP, so its size doesn't matter to the Worker. It sends the records in one request and the files one by one.
- A backup is a file that anyone can edit. So every column has a rule in `restore/tables.ts`, tests compare that list with the database, and a row that points to someone else's record loses the link or stays out.
- Whoever restores a cluster becomes its admin, and its rentals and files count toward their limits. Invitations, approvals, and other members don't come back.
- The messages that ypuf sends to tenants by itself turn off, because it can't know what happened since the backup.
- A file that hasn't come yet is in the next export and backup, with where it is. Its bytes have to be as long as the backup says, so a photo from another day can't take its place.
- A printed sticker keeps its code only for the person whose ypuf made the backup. The export has a seal that proves it. Otherwise someone who photographed a sticker could take over its page.
- A column that is added later needs a default in `restore/tables.ts`, because older backups don't have it.

---

## Done: ypuf in Chinese

Owner (2026-12-24): "we want the whole site to be available in chinese too. like it show detect the browser setting for language and auto set to that and as well as a setting that let's the user set the language too"

| Slice          | What                                                                                                                | Migration                    | Status   |
| -------------- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------- | -------- |
| Every page     | Simplified Chinese for every page, error, and log line, and for the demo's AI. A test fails when something has none |                              | Complete |
| Which language | The browser's at first. Settings changes it on every device, and pages without an account have a switch             | `0024_languages.sql`         | Complete |
| Emails         | Sign-in codes, the Monday report, invitations, and the reminders that strangers ask for                             | `0025_reminder_language.sql` | Complete |

**How it works**

- The English in the code is the key, so nothing about the English changed, and a missing translation shows English instead of nothing.
- What the server writes is English in the database and is translated where it's shown. So the log of last month reads in Chinese, too, and an AI always gets English.
- What people typed is never translated. Neither is what goes to a tenant, the county, or a tax preparer.
- A browser set to Traditional Chinese gets Simplified for now.
- The terms and the privacy page say that the English counts. A lawyer hasn't looked at either language yet.

## Done: property tax that keeps itself up

Owner (2026-12-24), on whether to collect bills from each county: "is it better to just have the owner input the property tax cost themselves?" So the owner types one number, and ypuf does the rest.

| Slice                          | What                                                                                                                            | Migration            | Status                                                        |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- | -------------------- | ------------------------------------------------------------- |
| The bill puts itself on        | From October 15, one for each Texas rental, due January 31, with about how much. Not when the lender pays or it's paid          | `0023_tax_bills.sql` | Complete                                                      |
| Home values load by themselves | `pnpm counties new` loads what's new for Travis and Williamson. A GitHub job runs it on Mondays and Thursdays, April to October |                      | Complete. The job waits for a Cloudflare token from the owner |

**How it works**

- Bills aren't collected from counties. Travis publishes every bill in one file, but Williamson turns away automated visits, and every other county is different again.
- The estimate comes from the owner's own tax rate and the county's value. Without a rate, it's last year's payment, moved by how the county's value changed. Without that, it's the county's value at 2%.
- Spring values wait for April 15. Williamson had the ones for 2027 online in December 2026, long before anyone had a notice to protest.
- Travis changes the names of its files but not what its page calls them, so that is what ypuf looks for. A changed page or a load of fewer than 150,000 homes stops the load and keeps the old values.
- Rehearsed on 2026-12-24 with Williamson's real draft for 2027, as if it were April 20: load, home screen, case, letter, and the email to strangers. It showed that Travis raises the version of its file almost every time (8.0.25 in 2024, 8.0.32 and 8.0.33 in 2026). Nothing we read has moved since 2021, so any 8.0 file is read now, and the homes themselves have to look the same as last year's.
- A spring list from Williamson counts only when it was changed in April or later. Before that, it's a draft.
- Last year's value comes from what was loaded before, for both counties.

## Done: messages that send themselves

Owner (2026-12-24), about an AI that drafts a text and sends the owner a link: "i feel like that doesn't really need an ai to draft the message lol". So ypuf does it itself.

| Slice             | What                                                                                                                | Migration               | Status         |
| ----------------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------- | -------------- |
| Automatic emails  | Late rent, who comes for a repair, and hard freezes, when a house rule says so. A preview shows who, and every word | `0022_own_messages.sql` | Complete       |
| Text from a tap   | Late rent has a button that opens the owner's own texting app with the reminder in it                               |                         | Complete       |
| ypuf's own number | Texts without a tap. Needs an account with a texting company, their approval, and tenants' OK                       |                         | Not wanted yet |

**How it works**

- The hourly job sends them, from 9 to 7 in Texas, in the name of whoever wrote the rules last, or of another admin once that person left. Answers go to their own email address.
- Reminders come at most every 5 days, and 3 times about the same rent. One the owner texted counts, too.
- It only sends what ypuf wrote from the books at that moment. A visit whose time says more than a time stays with the owner.
- A demo never sends any.

## Done: an AI you text

Owner (2026-12-24): "let's find a way to make instinct work since it has a number with it."

| Slice              | What                                                                                                                   | Migration               | Status   |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------- | ----------------------- | -------- |
| A one-time code    | Settings writes a text with a code, and the AI trades it for a key. The real Instinct refused, so this is gone again   | `0020_agent_keys.sql`   | Replaced |
| A login of its own | The owner makes the AI a login and saves it in its vault. It signs in at `/agent`, where a page has every tool         | `0021_agent_logins.sql` | Complete |
| The real Instinct  | It signed in with its vault and found the late tenant. Its line can only text its own person, so it can't text tenants |                         | Complete |

**What we learned from Instinct itself**

- 2026-12-24: it read `/agents.md` and understood it, but wouldn't take a key: "I don't have a secure way to capture and hold a key issued like that ... anything like that belongs in my vault, never in a text." It also stopped to say that the demo's rentals are made up, so the text now says that the demo is meant.
- Its vault fills in forms without showing it the password. So the way in is an ordinary sign-in form, and nothing after it ever shows the password.

**Why this way**

- Instinct publishes no way to add a connector. Vendors disagree on whether one works, so `/agents.md` also names `/mcp` for an AI that can.
- The page at `/agent` is plain HTML without scripts, so any browser an AI drives can use it. It runs the same operations as the connector, with the same approvals, house rules, and log.
- Its cookie only opens `/agent`. An AI can't end up in its person's own pages, where nothing would ask for a yes.
- Cloudflare turns away Python's own `urllib` by its name. The guide says so, instead of us lowering that protection.

## Done: the street does more

Owner's yes (2026-12-24): "yeah fix it and then do those", to these five, in this order, live on ypuf.com and the demo.

| Slice              | What                                                                                                                                                                                                                                                                     | Status   |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- |
| One evening        | The front page starts at sunset and ends at midnight. Every feature is a house whose light goes out                                                                                                                                                                      | Complete |
| Street life        | A van on the day of a visit, a sign while a listing is up, a truck on move-in day, bins the night before trash day. Many rentals fit as a neighborhood                                                                                                                   | Complete |
| A scene for a page | Rent, Repairs, Expenses, Property tax, Listings, and the mailbox each get a drawing of their own. On Rent, it's a front door for every lease, with the porch light on where rent is late                                                                                 | Complete |
| Your actual house  | Type an address, and the county's records fill in the type, size, and year, and pick a house that fits. Tap a photo to take its colors, without sending it anywhere. Brick, stone, stucco, a fence, and Texas plants. Zillow and Google don't allow using their pictures | Complete |
| Real weather       | The real sky over the first rental. Before a hard freeze, a message ready for every tenant, by email, by text from the owner's phone, or by the owner's own AI (`text_message`)                                                                                          | Complete |

**How the weather works**

- The forecast is from the National Weather Service: free for any use, no key. It only gets the middle of a three-digit ZIP area (`src/server/weather/areas.ts`), never an address.
- A hard freeze is four hours or more at 28 °F or less, the line Austin Water has used. What to do follows the city's current advice: cover outdoor faucets, open cabinets, and let one cold tap trickle.
- Each area is looked up at most every 90 minutes, by the hourly job or when someone looks. A forecast older than 12 hours isn't shown.

**How an AI texts for the owner**

- ypuf has no phone, and sending texts from a server needs registration with the phone companies. The owner's own phone, or an AI with a phone, needs neither.
- `text_message` is the way: it waits for a yes or a house rule, hands over the numbers and the exact words, and notes them as sent. An AI can read phone numbers anyway, so ypuf can't stop one that ignores the rules. It can only make the right way the easy one, and keep a record.

## Done: five more reasons to come and stay

Owner's yes (2026-12-24): "i like all of them. let's do them all." Built in this order, then shipped to ypuf.com and the demo.

| Slice            | What                                                                                                                           | Migration            | Status   |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------ | -------------------- | -------- |
| Tell me in April | A stranger checks an address, leaves an email address, and hears once when the county's new values are out, or when ypuf opens | `0015_reminders.sql` | Complete |
| Repeating bills  | Mortgage, insurance, HOA, and lawn care fill themselves in. A bill can belong to every property, such as umbrella insurance    | `0016_repeats.sql`   | Complete |
| House rules      | The owner writes once what an AI may do without asking. ypuf enforces it, whichever AI it is                                   | `0017_rules.sql`     | Complete |
| Your year        | The street with every light out, what got handled, and what a manager would have cost. No addresses, so it's safe to share     |                      | Complete |
| Better sticker   | Trash day, Wi-Fi, parking, and how to pay rent, next to the water shutoff and the repair report                                | `0018_sticker.sql`   | Complete |

**How reminders work**

- Off by default, because a private install shouldn't email strangers. On when anyone may sign up, or with `isOpeningSoon` in `hosting.json`.
- Nothing is kept or sent before the person clicks the link in a first email. That protects people from others typing their address, and our sending address from bounces.
- Resend's free plan sends 100 emails a day, shared with sign-ins. So at most 30 first emails a day and 2 reminders an hour.
- The reminder goes out when a newer tax year is loaded for the county. Someone has to run `pnpm counties` in April.

**How house rules work**

- Only a person with the admin role can write them. An AI can read them.
- A rule is checked where ypuf would otherwise ask, in `run.ts`. The log keeps the rule's words with what it let through.
- Reminders and visit notices go out without asking only when ypuf wrote them, word for word, from what the books say at that moment. Anything an AI wrote itself still asks.
- Limits: one reminder every 5 days per lease, and 3 bookings in 7 days. After that, it asks.
- `book_repair` is new. Before it, an AI could write down a visit that nobody had agreed to pay for.
- An AI can't change the name, phone, or email of someone the rules trust. Otherwise it could point a rule at anyone.
- Deleting and letting people in always ask. There is no rule for those.

**How the year works**

- Counted: rent payments, bills, other expenses, repairs, messages, leases, deposits, and protests. A bill or a repair and the expense it leaves behind count once.
- The browser draws the picture (`src/client/year/`), so no picture of anyone's street is made or kept on the server.
- Until March it shows the year before. From December 24 to January 31, a street with every light out links to it.

**How the sticker works now**

- Water still comes first, on paper and on the page. The printed one only says that the code also knows trash day and the rest, so nothing on paper goes out of date.
- Tenants send money where it says how to pay. An AI can only change that with `set_how_to_pay`, which waits for a person, and no house rule covers it.
- A new unit's form starts with the last one's trash day, parking, and how to pay. Never with its shutoffs or Wi-Fi.
- The export has `Stickers.csv` instead of `Shutoffs.csv`.

**How repeating bills work**

- Paying one adds the next, on the same day of the month, or the last day when the month is shorter.
- A bill the bank pays by itself goes into the books on its day, by the hourly job, under the name Autopay. It never turns a light on.
- Given a rate, a balance, and the escrow, each mortgage payment is split. Interest goes on line 12. Principal and escrow are recorded but not deducted.
- Paying a bill for every property records one shared expense, split the way shared expenses already are.

---

## Done: the demo at demo.ypuf.com

Owner's goal (2026-12-24): a demo that shows the complete app with everything we discussed. Whatever is missing goes into the app first. A landlord who tries it should want it for themselves, above all because an AI agent can help with every part.

**How the demo works**

- It is the real app, not a copy. One click makes a throwaway account full of made-up rentals. Nobody signs in, no email goes out, and the account is deleted after a day.
- Visitors can connect their own AI to it, or watch a scripted one work. The scripted one says that it is scripted, and what it does is real: it runs the same operations, marked as an agent, and waits for the same approvals.
- It runs apart from ypuf.com: its own Worker, database, and file storage.

**Build order**

| Slice         | What                                                                                                                                      | Migration           | Status   |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------- | -------- |
| Shared pieces | `NeedSource` (what lights a window), `PLACES` (navigation), the "Everything" page                                                         |                     | Complete |
| Units         | What kind of place it is, and the units inside it                                                                                         | `0007_units.sql`    | Complete |
| Rent          | Leases, tenants, rent ledger, bank statement matching, messages, deadline keeper, move-in and move-out                                    | `0011_rent.sql`     | Complete |
| Property tax  | County values, comparable homes, protest packets, results, the address check that needs no account                                        | `0008_taxes.sql`    | Complete |
| Repairs       | Repairs, vendors, unit stickers, price book                                                                                               | `0009_repairs.sql`  | Complete |
| Listings      | Listing builder, playbooks, fair housing check, emailing in receipts                                                                      | `0010_listings.sql` | Complete |
| Tax time      | The owner's own names for expenses, repair or improvement, depreciation, split payments, a filled-in Schedule E worksheet, year-end check | `0012_tax_time.sql` | Complete |
| Monday report | The week on one page, and by email on Mondays: money in and out, repairs, what the AI did, and what's still open                          | `0013_reports.sql`  | Complete |
| Demo          | Throwaway accounts, sample rentals, the scripted AI, the showcase page                                                                    | `0014_demo.sql`     | Complete |
| Online        | demo.ypuf.com, then a look at every page on a phone and a computer                                                                        |                     | Complete |

**Agreed between slices**

- Units are records (`units`), such as the two sides of a duplex or a garage apartment. A single home has none. Other records point to one with `unit_id`, null for the whole place. A building counts as one property, however many units it has.
- Each feature adds its `NeedSource` to `home.ts`, its place to `places.ts`, its tables to the export, and its rules to `test/permissions.test.ts`.
- Pages: `/rent`, `/leases/:id`, `/taxes`, `/taxes/:propertyId`, `/repairs`, `/repairs/:id`, `/listings`, `/listings/:id`. Without signing in: `/check` (address check) and `/unit/:token` (sticker).

---

## Stage 1: Foundation

**Goal**: A landlord signs in, adds properties to a cluster, invites people, and logs expenses with receipts, in the browser or through their agent.
**Slices**:

1. [x] Core: operations, clusters, roles, invitations, owners and LLC shares, properties with the 3-property limit, expenses in Schedule E categories, approvals, activity log
2. [x] Files and leaving: receipt and photo upload, full export, delete everything
3. [x] Sign-in for people (email with a link and a code, sent by Resend with Cloudflare as the backup) and agents (`/mcp`)
4. [x] Home screen and the everyday screens, designed with the owner through Impeccable (`DESIGN.md`)
5. [x] Shoebox import: the owner's agent reads their email, folders, and spreadsheets, and drafts every property and expense for one bulk approval
6. [x] Automatic backup: every week, to a storage bucket the owner controls
7. [ ] First deploy. Ready: `docs/self-hosting.md`, `pnpm ship`, a private mode (`people` in `hosting.json`), CI, and README. Waiting for the owner's accounts. `NOTICE.md` comes with the first borrowed code

**Found along the way, not built yet**:

- Moving a property to another cluster. Until then, someone who leaves a shared cluster has to transfer or delete their properties there first.
- Receipts attached to imported expenses. An agent can attach them after the owner adds the expenses, but not to the drafts.
- Taking back a whole import at once. Until then, its expenses are deleted one by one.
- An undo button for what people do themselves. What an AI did can be taken back.
- Test with real Claude and Muse connections once there is a public address. So far only our own test agent has connected.
- Exports and backups on Cloudflare's free plan, which stops a request after 10 ms of computing. Measured on our own computer on 2026-12-24, with the simulated database included: pages and agent requests 3 to 7 ms, one backup step 30 to 50 ms, an export of 53 files 40 ms. So everyday use fits, and those two probably don't.
- Photos and receipts in a backup to a real bucket, and a restore from one. The records reached a real Backblaze B2 bucket on 2026-12-24. Files have only gone to a local S3 server so far.
- Backup to Google Drive or by email, for owners who don't want a bucket.

**Success Criteria**:

- Claude, connected to `/mcp`, adds a property and files a receipt photo as a categorized expense.
- A viewer cannot change anything, by browser or by agent.
- A year of expenses exports by property and Schedule E line.
- An agent drafts a spreadsheet's worth of expenses, nothing counts until a person adds them, and a second import doesn't add them twice unnoticed.
- A fourth property is refused with how to ask for more, and raising the limit by hand lets it through.
- An account exports completely, and the export opens in a spreadsheet without ypuf.
- A weekly backup reaches the owner's own bucket, sends each file once, and says so when it fails.

**Tests**: role matrix for every operation; cross-cluster access attempts; web and agent operation parity; approval required for each risky action; receipt file limits and types; export totals match the ledger.
**Status**: In Progress

## Stage 2: Property tax, live before notices arrive

**Goal**: Enter an address, see whether each rental is appraised above similar homes, and get a ready-to-file protest for every one worth protesting.
**Deadline**: working on 2026 data by mid-March 2027; loads 2027 preliminary values when posted. General protest deadline: May 17, 2027.
**Includes**: import jobs for both counties; address matching; comparable selection; an odds estimate from past results (Williamson; Travis if its data allows); deadlines; bulk protest packets; filing playbook; results tracking. A public address check with no account, as the way people find us.
**Success Criteria**:

- The owner's own properties in both counties match the district's records exactly.
- 20 properties produce 20 packets in one action.
- Every packet shows each comparable, its source, and the math.
  **Tests**: parser against real sample rows from each county; comparable selection on fixed cases; deadline rules including weekends and late notices; re-running past protests to check the odds estimate; packet totals recomputed independently.
  **Why owners win less often** (answered 2026-12-24 from Williamson's 2026 results): 676 of 2,948 owners without an agent (23%) never showed up, and next to none of them got anything. Of those who did, 71% with a gap of 10% or more got a lower value (96 protests, usual cut 8.7%), 65% with a gap of 3 to 10% (212 protests, 3.9%), and 48% with less or none. `node scripts/protest-odds.ts` works these out again.
  **Status**: In Progress. Built, and run on the real 2026 values of both counties: 594,059 homes in 129 MB. About 22% of Travis houses and 12% of Williamson houses without a homestead exemption come out as worth protesting. Left: check the owner's own properties against the district, load it online, and load the 2027 values once notices go out.

## Stage 3: Run the rental

**Goal**: Know who paid, chase who didn't, and track repairs.
**Includes**: tenants, leases, monthly charges, bank statement import and matching, reminder drafts, work orders and vendors, lease-end alerts, a forwarding email address for bills and receipts. Also:

- **Monday report**: a weekly summary with the few items that need a yes.
- **Unit sticker**: a QR code in each unit to report a repair with photos and find the water shutoff. No tenant login.
- **Deadline keeper**: state rules as data. Texas first: deposit refund or itemized list within 30 days of move-out (Property Code 92.103), rekey within 7 days of turnover (92.156), late fee limits (92.019).
- **Move-in and move-out record**: dated photos by room, compared side by side to support deposit deductions.

**Success Criteria**: a real bank CSV matches a month of rent with every uncertain match held for review; no message reaches a tenant without approval.
**Tests**: matching cases ported from OpenProperty; partial, late, and combined payments; duplicate imports; reminder timing; hostile text in an inbound email changes nothing.
**Status**: In Progress. Built and tested. Left: a real bank's CSV, and a Monday email that really arrives.

## Stage 4: Fill the vacancy

**Goal**: Turn photos and facts into a listing any personal agent can post.
**Includes**: listing builder; playbooks for Zillow and HotPads; fair housing wording check; the playbook format documented so others can contribute.
**What Zillow's terms say** (read 2026-12-24, links in `docs/playbooks.md`): one listing in Zillow Rental Manager also shows on Trulia and HotPads. The terms forbid automated tools that collect information, getting around a CAPTCHA, and sharing an account. They don't mention an AI filling in the owner's own listing, so the playbook has the agent tell the owner that and wait for their yes. The official rental feed (approval plus 4 to 6 weeks of testing) is still open.
**Success Criteria**: one property goes from photos to a complete posting package; Muse and Claude can both follow the playbook.
**Tests**: required fields per site; wording check on known violations; playbook format validation.
**Status**: In Progress. Built and tested, with emailing in receipts. Nobody has posted a real listing with a playbook yet, or sent an email to a hosted ypuf.

## Stage 5: Open it up

**Goal**: Anyone can self-host, and anyone can add a county.
**Includes**: one-click Cloudflare deploy; county pack template and validator; a playbook that lets an agent draft a new county pack; opt-in, anonymous repair price book by area; paid plans above the free limit; security review; landing page (done with the demo).
**Success Criteria**: a fresh Cloudflare account reaches a working install by following only the guide; a third county ships using only the template.
**Tests**: clean-account deploy; pack validator on good and broken packs.
**Status**: In Progress. The landing page and the price book are done.

---

## Design

1. `PRODUCT.md` is written (2026-12-23).
2. The owner chose the look, Evening street, from sketches (2026-12-23). The first screens passed the finish review on 2026-12-24.
3. `DESIGN.md` describes what was built. Read it before adding a page, and update it when a page adds something new.
4. Every stage ends with `/impeccable critique` and `/impeccable audit`.

The app is a tool people use to finish a task, so clarity comes first there. The landing page is where the personality goes.
Swearing never appears in anything sent to a county, tenant, or accountant.

## Not doing

Moving money, screening tenants ourselves, legal advice, filing on anyone's behalf, full double-entry accounting, native mobile apps.

## Needs the owner

- [x] Renew ypuf.com (expires 2027-02-24). It renews by itself at Porkbun, and it's already on Cloudflare (owner, 2026-12-24).
- [ ] Two or three real addresses per county for testing (keep them out of the public repo).
- [x] Pick from the proposed additions: all of them (2026-12-23).
- [x] An address for "I need more than 3 properties" emails: upgrade@ypuf.com (2026-12-24).
- [ ] Send a test email to upgrade@ypuf.com. Forwarding is on for every address at ypuf.com (checked 2026-12-24), but nobody has tried it.
- [x] Remove the old GitHub Pages records for ypuf.com and www.ypuf.com (2026-12-24). www doesn't lead anywhere yet.
- [x] The storage limit per account: 1 GB (2026-12-24).
- [x] A Resend account with ypuf.com verified (2026-12-24). It accepted a sign-in email from hello@ypuf.com. ypuf.com has the key (send-only); the demo never sends email, so it doesn't.
- [x] Workers Paid: the owner already has it (2026-12-24). Backups and exports fit, and Cloudflare can email anyone once ypuf.com is set up for sending.
- [x] Privacy policy and terms, written from what the code does (2026-12-24).
- [ ] Before other landlords get in: read both, put a legal or company name in `runBy` if "momentmaker" isn't it, confirm Texas law, and have a lawyer look.
