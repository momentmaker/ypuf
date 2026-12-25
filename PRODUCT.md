# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

TypeScript, Hono, React, and Vite on Cloudflare Workers, with D1 and R2. Proposed by Claude; the owner raised no objection.

## Users

Landlords who manage their own rentals because they don't want to pay a property manager. They have 1 to about 20 properties, all rentals.

- **On a phone:** receipts and repairs, often on site.
- **On a computer:** property taxes and rent.
- **Through their own AI agent:** any of it.

People they invite share a cluster of properties as admin, manager, or viewer.

The owner of this project tracks their rentals mainly in Excel today. That is the tool to beat.

## Product Purpose

Everything a property manager does, without the property manager. Success means an owner runs their rentals from ypuf and never needs to hire one.

## Positioning

The owner's own AI agent can run the whole product. Everything a person can do on the site, an agent they authorize can do too, within the role it was given.
ypuf is open source (MIT) and can be self-hosted. The hosted version is free for up to 3 properties. Owners who need more write to upgrade@ypuf.com, and paid plans come later. Users bring their own AI. The one thing ypuf's own does is read receipts, for people who turn that on.
Leaving is easy: one export holds every record, receipt, and photo in formats that open without ypuf.

## Operating Context

- First market: Travis and Williamson counties, Texas. Then the rest of Texas, then the US.
- Seasonal peak: Texas appraisal notices arrive in spring. The general 2027 protest deadline is May 17.
- Source material: receipts, bank statements, leases, county appraisal records, and property photos.
- Outputs go to counties, accountants, tenants, and listing sites.

## Capabilities and Constraints

- Planned: property tax lookup and protest packets, rent tracking, a weekly report, legal deadlines, move-in and move-out photo records, and listing packages for sites such as Zillow and HotPads.
- Agents draft. A person approves anything that deletes, contacts a tenant, invites someone, or changes access.
- ypuf never moves money and never files a protest for the owner.
- Terms: "cluster" (a shared group of properties), "playbook" (step-by-step instructions any agent can follow).
- Built so far: everything in the README under "What works today". The demo is at demo.ypuf.com. ypuf.com is online since 2026-12-24, for the owner only.
- Undecided: the storage limit per account and future prices. Do not show prices.

## Brand Commitments

- Full name: "your property, unf*ed", spelled with the asterisk. Domain: ypuf.com.
- The full name and any swearing appear only on the landing page and the home screen. Everywhere else the product is "ypuf".
- Nothing sent to a county, tenant, or accountant swears.
- The owner wants the design to be "super clean", "simple and very chic and elegant", and "super awesome": something "a boomer would love" that also appeals to Gen Z and Gen Alpha (2026-12-24).

## Home Screen

- First, what needs the owner, ranked by dollars and deadline.
- When nothing does, how the year is going for each property.

Look (owner, 2026-12-23: "i like the vibe of the evening street"): the owner's properties stand on one street. A lit window means that house needs them, and finishing the task turns the light off. Unfiled receipts wait in the mailbox. When everything is done the street is asleep and each house shows its year. The words and amounts are always written under each house, so the picture never carries meaning alone.

What would make it feel wrong (Claude's proposal when the owner asked for it, 2026-12-23; not yet confirmed):

- Slower than Excel for adding a row.
- Numbers hidden behind big cards, when Excel shows every row at once.
- Decoration posing as help: charts nobody asked for, greetings, badges for things that aren't urgent.
- Jokes next to real money.
- Totals that don't open to the rows behind them.

## Evidence on Hand

- Williamson County 2026 protest results, computed from the district's open data on 2026-12-23. Figures and caveats are in `IMPLEMENTATION_PLAN.md`.
- No users, testimonials, logo, or savings claims exist. The screenshot in `docs/` shows made-up houses. Do not invent them.

## Product Principles

1. Clarity first: the owner should see what needs them and what it's worth.
2. The agent and the person use the same product, with the same limits.
3. The owner makes every decision that can't be undone.
4. The owner's records are theirs: easy to export, easy to delete.
5. Show the source and the math behind every number.
