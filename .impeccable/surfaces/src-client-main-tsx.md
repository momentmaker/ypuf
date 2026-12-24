---
version: 1
slug: "src-client-main-tsx"
primary_target: "src/client/main.tsx"
related_targets: ["src/client/street/Street.tsx","index.html"]
---

# ypuf app

- **Mode:** operate
- **Scope:** the signed-in app (home street, properties, expenses, files, settings), sign-in, and the pages where an owner connects or approves their AI. The public landing page is a separate surface and comes later.
- **Audience:** owners of 1 to 20 rentals who track them in Excel today. Phone on site for receipts and repairs, computer for taxes and rent. Ages from Gen Alpha to boomers.
- **Job:** see what needs them, finish it, and leave. Add a row faster than Excel.
- **Proof:** the owner's own houses, bills, and totals. Every total opens to its rows.
- **Constraints:** words and amounts are always written, so the picture never carries meaning alone. Swearing only on the home screen and the landing page. No prices. Every action by keyboard. Works at 360 px.

## Direction contract

- **THESIS:** The owner's rentals stand on one street under the real sky of the place they are in, and a lit window means that house needs them. It refuses the dashboard of cards.
- **OWN-WORLD:** Flat, sunlit houses in their real colors against a sky colored by the sun's height; lamp gold is the only accent, and it only ever marks what needs the owner or the one action to take. Marcellus for place names and headlines, Hanken Grotesk for everything read or typed. Below the horizon the work surface is plain: plain white by day, evening navy after dark, hairline tables, no cards.
- **STORY:** The owner sees how many houses need them and why, finishes each in one or two taps, watches the light go out, and leaves when the street is asleep. From there, each house opens to its records and every total opens to its rows.
- **FIRST VIEWPORT:** Standard top bar (Home, Properties, Expenses, Files, Settings, and one gold action). Below it, top left, the headline at up to 76 px and one sentence of detail. The street runs along the lower half at full width, one house per property with its name, task, amount, deadline, and button beneath it, then the mailbox and an empty lot with an "Add a property" sign. On a phone, one house fills the width, the next one peeks in, and tabs sit at the bottom.
- **FORM:** Evening street, position 1 on the ordered list, chosen by the owner over the assigned index 6. SEED REFERENCE seed:bfb03b906f9f2c7f
- **FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"

Signature move: finishing a task turns that house's light off. It is the only authored motion.

On working pages the world gives four things: type, palette, density, and a strip of the same sky across the top, where a property's own house stands on the horizon. Everything under the strip is a standard web page with standard controls.

## Light

The work surface is light while the sun is up at the owner's properties and evening navy when it is down. Receipts are handled outdoors in daylight and taxes at a desk at night, so the scene decides it. Settings can lock either one.

## Open decisions

- The landing page.
- Whether tenants ever see a page of their own.
