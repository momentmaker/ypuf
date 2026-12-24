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

## Product Purpose

Everything a property manager does, without the property manager. Success means an owner runs their rentals from ypuf and never needs to hire one.

## Positioning

The owner's own AI agent can run the whole product. Everything a person can do on the site, an agent they authorize can do too, within the role it was given.
ypuf is open source (MIT) and can be self-hosted. The hosted version is free for up to 3 properties. Owners who need more ask by email, and paid plans come later. Users bring their own AI.
Leaving is easy: one export holds every record, receipt, and photo in formats that open without ypuf.

## Operating Context

- First market: Travis and Williamson counties, Texas. Then the rest of Texas, then the US.
- Seasonal peak: Texas appraisal notices arrive in spring. The general 2027 protest deadline is May 17.
- Source material: receipts, bank statements, leases, county appraisal records, and property photos.
- Outputs go to counties, accountants, tenants, and listing sites.

## Capabilities and Constraints

- Planned: clusters and roles, owner entities such as LLCs, expenses with receipts, import of existing records, full export and automatic backup, property tax lookup and protest packets, rent tracking, repairs, a weekly report, a repair QR code per unit, legal deadlines, move-in and move-out photo records, and listing packages for sites such as Zillow and HotPads.
- Agents draft. A person approves anything that deletes, contacts a tenant, invites someone, or changes access.
- ypuf never moves money and never files a protest for the owner.
- Terms: "cluster" (a shared group of properties), "playbook" (step-by-step instructions any agent can follow).
- Nothing is built yet.
- Undecided: the storage limit per account, the contact address for limit requests, and future prices. Do not show prices.

## Brand Commitments

- Full name: "your property, unf*ed", spelled with the asterisk. Domain: ypuf.com.
- The full name and any swearing appear only on the landing page and the home screen. Everywhere else the product is "ypuf".
- Nothing sent to a county, tenant, or accountant swears.
- The owner wants the design to be "super clean".

## Evidence on Hand

- Williamson County 2026 protest results, computed from the district's open data on 2026-12-23. Figures and caveats are in `IMPLEMENTATION_PLAN.md`.
- No users, testimonials, screenshots, logo, or savings claims exist. Do not invent them.

## Product Principles

1. Clarity first: the owner should see what needs them and what it's worth.
2. The agent and the person use the same product, with the same limits.
3. The owner makes every decision that can't be undone.
4. The owner's records are theirs: easy to export, easy to delete.
5. Show the source and the math behind every number.
