---
name: ypuf
description: The owner's rentals on one street, under the real sky above them
colors:
  lamp-gold: "#ffd27a"
  lamp-gold-hover: "#ffe0a3"
  on-gold: "#1c2036"
  page: "#ffffff"
  page-night: "#0c1531"
  panel: "#f1f5fa"
  panel-night: "#142042"
  ink: "#16203a"
  ink-night: "#f0f3fb"
  soft: "#4c5875"
  soft-night: "#b4c1e0"
  line: "#d9e0ea"
  line-night: "#28355c"
  border: "#76829e"
  border-night: "#7385b4"
  link: "#1f4a86"
  link-night: "#b3c8ff"
  danger: "#a32c1b"
  danger-night: "#ffa08d"
  selected: "#fff2d6"
  selected-night: "#2b2f45"
  sky-ink-light: "#ffffff"
  sky-ink-dark: "#02060f"
  ground-soft: "#c3cfea"
  ground-deep: "#0a1228"
typography:
  display:
    fontFamily: "Marcellus, Georgia, serif"
    fontSize: "min(clamp(3.5rem, 5.3vw, 4.75rem), 8.4svh)"
    fontWeight: 400
    lineHeight: 1.04
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Marcellus, Georgia, serif"
    fontSize: "2.75rem"
    fontWeight: 400
    lineHeight: 1.08
    letterSpacing: "-0.015em"
  title:
    fontFamily: "Marcellus, Georgia, serif"
    fontSize: "1.625rem"
    fontWeight: 400
    lineHeight: 1.2
  body:
    fontFamily: "Hanken Grotesk Variable, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "lnum, tnum"
  label:
    fontFamily: "Hanken Grotesk Variable, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 500
    lineHeight: 1.5
rounded:
  sm: "8px"
  md: "10px"
  lg: "12px"
  dialog: "18px"
  pill: "99px"
spacing:
  label-gap: "6px"
  field-gap: "22px"
  section-gap: "52px"
  page-top: "40px"
  page-bottom: "96px"
  side-phone: "20px"
components:
  button:
    backgroundColor: "{colors.lamp-gold}"
    textColor: "{colors.on-gold}"
    rounded: "{rounded.pill}"
    padding: "0 24px"
    height: "46px"
  button-hover:
    backgroundColor: "{colors.lamp-gold-hover}"
  button-quiet:
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "0 24px"
    height: "46px"
  button-quiet-hover:
    backgroundColor: "{colors.panel}"
  button-danger:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.page}"
    rounded: "{rounded.pill}"
    padding: "0 24px"
    height: "46px"
  text-button:
    textColor: "{colors.link}"
    height: "44px"
    padding: "0 6px"
  need-action:
    backgroundColor: "{colors.lamp-gold}"
    textColor: "{colors.on-gold}"
    rounded: "{rounded.pill}"
    padding: "0 20px"
    height: "44px"
  input:
    backgroundColor: "{colors.page}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "0 14px"
    height: "46px"
  dialog:
    backgroundColor: "{colors.page}"
    textColor: "{colors.ink}"
    rounded: "{rounded.dialog}"
    padding: "28px"
    width: "min(460px, calc(100vw - 40px))"
---

# Design System: ypuf

## Overview

**Creative North Star: "The Evening Street"**

The owner's rentals stand on one street under the real sky above them. A lit window means that house needs the owner; finishing the task turns the light off. What it needs is always said in words below the street, one question at a time, so the picture never carries meaning alone.

There are two kinds of screen. The home screen and sign-in are the whole street (`Backdrop`). Every other page is a plain work page (`Page`): a strip of the same sky across the top, then standard controls and tables on a flat surface.

**Key Characteristics:**
- Sky colors come from the sun's height, never from a fixed palette.
- One accent, lamp gold.
- Work pages are white by day and navy by night, with hairlines and no cards.
- Houses are drawn in code and tinted by one daylight filter.

## Colors

A real sky, one lamp, and plain paper below the horizon. Colors ending in `-night` replace their day partner under `[data-theme="night"]`; in CSS both use one variable, such as `var(--page)`.

### Primary
- **Lamp Gold** (`--gold`): what needs the owner, or the action to take. Always with `--on-gold` text. It turns `--bright-gold` under the pointer.
- **Selected** (`--selected`): a pale gold tint behind a chosen option or a likely duplicate receipt.

### Neutral
- **Page, Panel:** the work surface, and its quiet tone for hovered rows and empty thumbnails.
- **Ink, Soft:** main text, and secondary text such as dates, hints, and table headings.
- **Line, Border:** hairlines between rows, and the stronger edge of controls.
- **Link, Danger:** text actions and focus rings; errors, late dates, and deletion.
- **Ground Soft, Ground Deep:** secondary words on the street's ground, and the phone tabs' background.

### The sky
`lightAt(sunHeight)` in `street/sky.ts` mixes five color keys, at -16, -6, -1, 8, and 30 degrees, into the sky, hills, ground, house tint, lamp strength, and stars. The place is the state and ZIP code of the first property on the street (Austin until one is known). Latitude and longitude are per state, so it is close, not exact.

The work surface is light while the sun is above -3 degrees. Settings can lock it light or dark; the sky still follows the sun.

### Named Rules
**The Lamp Rule.** Gold marks only what needs the owner or the action to take. Never use it for decoration, headings, or status that needs nothing.

**The One Ink Rule.** All words on a sky share `--sky-ink`, white or near-black, whichever has the better worst-case contrast. Put `useSkyInk()` and `data-sky` on the wrapper and `on-sky` on the words. `readableSky` then deepens or hazes the sky behind them at sunrise and sunset, and the horizon keeps its own colors.

## Typography

**Display Font:** Marcellus (with Georgia, serif)
**Body Font:** Hanken Grotesk Variable (with system-ui, sans-serif)

Marcellus is for place names and headings, in its one weight (400). Hanken Grotesk is for everything read or typed, with lining, tabular numbers everywhere so amounts line up.

### Hierarchy
- **Display:** the home and sign-in headline. 2.75rem on phones, 2.25rem on short phones.
- **Headline:** the page title on the strip. 2.125rem on phones.
- **Title:** section and dialog headings. House names under the street are 1.5625rem, and plain 1.125rem body type while a question is asked, because then the question is the title.
- **Body:** all text and controls. Paragraphs stop at 66ch. Names use 500; buttons and totals use 600.
- **Label:** field labels, hints, and table headings; hints use 400. Only the phone tabs go smaller (0.8125rem).

### Chinese

Headings are in Songti or Noto Serif, which have the same contrast of thick and thin as Marcellus, and text is in PingFang or Noto Sans. Both come with the device, because a Chinese web font is several megabytes. Latin letters and numbers keep our own fonts. Headings get more line height and no tight spacing, and the headline on a phone is small enough that no word breaks in the middle.

## Layout

Content is up to 1320px wide, with `--side` margins of at least 60px (32px from 761 to 920px, 20px on phones). The top bar is 92px high, 64px on phones. The strip is 216px, or 300px with a house; on phones, 184px and 340px. It grows when a title needs two lines.

Sections sit 52px apart. `.columns` splits 7:5 and `.split` splits 5:7; both become one column when narrow (at 1100px and 900px). Phones start at 760px: navigation moves to bottom tabs (64px), and expense rows stack into lines. The expense entry row becomes a short form, and the Schedule E table becomes a list of houses, at 1000px.

On the street, `layOut` makes houses as large as fit without a roof reaching the words. A phone shows one house with the next peeking in. The space below the houses stays the same from the first question to the last, so the street never jumps.

## Elevation & Depth

Work pages are flat: hairlines and the panel tone separate things, not shadows. Only what floats has a shadow: dialogs (`0 24px 70px rgb(4 10 30 / 0.45)`) and the sign-in field over the sky (`0 10px 30px rgb(7 14 38 / 0.18)`).

## Shapes

Buttons are pills (99px). Fields have 10px corners; thumbnails and table-row inputs, 8px; picker choices, 12px; dialogs, 18px. Rows are square and full width, with 1px hairlines; a 2px ink rule marks a sum.

Houses are SVG in `street/buildings.tsx`, `nature.tsx`, and `shapes.tsx`: flat shapes, no outlines, ground at y = 0. `paint.ts` holds the wall, roof, and door colors offered to owners. Icons are 24-unit line drawings with a 1.75 stroke and round ends (`ui/Icon.tsx`).

## Components

### Buttons
- **Gold (`.button`):** saves, sends, or adds. Lightens on hover, shrinks to 98% when pressed, 60% opacity when disabled.
- **Quiet (`.button quiet`):** a 1.5px inset border for actions beside the main one.
- **Danger (`.button danger`):** confirms a deletion. Darkens on hover (lightens at night).
- **Text (`.text-button`):** underlined, for small actions. Add `quiet` in table rows and `danger` for deletion.
- **Need action (`.do`):** finishes one need. Solid gold on work pages and for the question below the street, where it is the only gold button.

### Inputs
Use `Field` for the label, hint, and `aria-describedby`, and `Problem` for errors. The owner's own word for a cost comes first, and its tax line sits under it in small `--soft` type (`.on-line`), changeable but never in the way. Focus is a 3px `--link` ring. On the sky the ring takes `--sky-ink`, like the words. On the street's ground it is gold.

### Navigation
Three places, in `ui/places.ts`: Home, Rentals, Money. Then one white pill, Everything, that opens the box, never gold, because it isn't the thing to do now. What belongs to no place, such as the settings, stands in the box and goes back to Home. A new page goes under one of them (`leadsTo`), which gives it a way back and keeps its place lit in the menu. It doesn't get a place of its own. A page goes back to where it belongs, unless the link to it says otherwise (`backTo` in `client/links.ts`). That lasts through a look at the pages under it. Text links in the top bar; the current one is heavier (600) with a 2px underline. Phones use bottom tabs with icons.

### Drawn things
Every page has a thing from the street (`Thing`, listed in `DRAWN_PAGES`): the toolbox is repairs, the envelope is bills, the courthouse is property tax. A thing means the same everywhere, so somebody learns it once. The mailbox is only for receipts, as on the street. Its name always stands below it.

- `Shelf` puts them next to each other on one ground line, and never in cards. Under the name are two or three words at most (`notes.ts`), and nothing at all when there is nothing to know.
- The lamp comes on by the same rule as the windows on the street (`lit-pages.ts`). It needs no words of its own, except for screen readers.
- Things are 64 units wide, stand on y = 64, and have flat colors without outlines. Gold is only for lamps and small metal parts. The line icons (`Icon`) stay for buttons and for the tabs on a phone.
- The thing that somebody tapped stands on the horizon of the page it leads to (`drawnPageAt`), and moves there (`Gliding`). A page with its own `scene` keeps that: the mailbox, and the courthouse of the property tax.
- `work-things.tsx` has what breaks and what money goes to: a sink, a fence, an umbrella for insurance. `pictures.ts` picks one, from the kind of work or the tax line first, and then from the words. When nothing fits, it's the toolbox or the receipt, never a guess that could be wrong.
- `marksOf` says how a rental stands in a few marks instead of a sentence. One of them is lit whenever the house's windows are.

### Front doors
Money starts with a front door for each tenant (`DoorRow`), who is late first, with the porch light on. The names stand on the ground. A door keeps its color when the rent comes in. More than seven become "6 more", which leads to the rent.

### The open house
A home's page is the house without its front wall (`OpenHouse`), with one room for each unit, up to nine. The rules for what goes in which room are in `client/inside.ts`. A lit room needs the owner. A tap on it changes the card beside it (`RoomCard`): who lives there, what to do, and the button for it. What is about the house itself is up in the roof. A place with more units, and land, keep the list "Needs you".

- What broke lies in the room: a bucket under a leak, or the toolbox. An application is a letter on the floor of the empty unit.
- Everybody is the same blue silhouette. ypuf doesn't know how anybody looks, and must never guess.
- Until ypuf knows who lives there, the front of the house stays on.
- The rest of the page is things that open right there, one at a time (`Drawers`). A link to something in one opens it. A lease still has folds (`Fold`).

### The box
"Everything" (`client/box/`) opens over any page on a computer, and fills the screen from the top on a phone, so that the keyboard never covers what it says. Empty, it's a map: what comes as a photo or a file, and every page as its drawing (`EverythingMap`), so that nothing is more than two taps away and nobody has to know which menu something is in. The field has an example with the owner's own tenant in it. With words in it, the box shows only what they mean.

- What ypuf understood is a headline, what follows from it is one line ("$745.00 stays open."), and one gold button writes it down. Enter only goes to the button. Afterwards a note says so, with Undo.
- It asks only for what the words left out. A second meaning is a row below, never a question first.
- Words it can't write down are a search. It never guesses a meaning for money that nobody spent, such as a deposit, a late fee, or a refund.
- Rent and moves need a sentence that says nothing else, because they change what a tenant owes (`shape.ts`). It's read in its order, since "Marcus paid 50" and "paid Marcus 50" are two different things. One word that ypuf doesn't know, and it shows the tenant instead. A cost or a repair can have any words in it: those are what it's called.
- Rules, no AI (`understand.ts`, with a sentence for each rule in its tests). A new rule comes with the sentence somebody would type, in English and in Chinese. `whole-sentence.test.ts` puts forty other things behind each payment and each move, and none of them may turn it into something else.

### Tables and lists
`.sheet` for tables, `.rows` with `.row` for lists. Amounts align right, and totals link to the rows behind them. Where a person ticks many rows, each row is one label (`.draft-rows`), so a tap anywhere on it counts. `LitWindow` marks a row that needs the owner. Use `.steps` for numbered instructions, inside `<details className="more">` when there is more than one way to do it.

### Spread
One number among others like it (`ui/Spread.tsx`): a hairline of dollars with a dot for each similar home, a tick at the middle one, and the owner's own. The owner's mark is a lit window only while there is something to do; otherwise it is an ink dot. The two numbers that matter are written out, and a sentence for screen readers says the rest.

On the new-rent page the owner's mark is the number they type, and it slides along as they type it. Words come from the page (`words`).

### Photos

Wherever ypuf wants a photo or a receipt, a phone has two buttons (`ui/CameraOrFile.tsx`). The first one opens the camera right away. The one beside it is for what is already on the phone, and it's quieter. A computer has only one button, because there the first would show the same files. Chrome on newer Android phones leaves the camera out of a menu for photos, so without the first button there would be no camera at all. Phones don't keep what a page takes with the camera, so it can't get lost: a receipt waits in the outbox until there is a signal, and any other photo stays beside the button, which then says "Send 1 photo again". The small "Add receipt" on a row of the expenses table stays one button.

### Pages behind a drawing
Each one says its answer at the top instead of its name (`headings.ts`): "$2,195 isn't in yet.", "3 things to fix.", "Next: $285 by January 6." The browser tab keeps the short name.

- **Rows** are `DrawnRow`: a picture, the name with one line about it, what shows the data, and what to do. The columns stand under each other. At most one gold button in a row, and only when the row needs the owner. A tap anywhere on the row opens it. A tool that an icon says well enough is a `RoundTool`, with its words for screen readers and on hover.
- **Rent:** twelve windows (`RentMonths`), the newest on the right. Filled is on time, hollow is late but paid, dashed isn't in yet, and lit is late. The key below shows only the looks that are on the page. The door has the same color as on Money.
- **Repairs:** a road to the house (`Road`). It's dotted while nobody is coming. The van leaves two weeks before the visit and is at the door on the day.
- **Bills:** each day is a page of a calendar (`DayTile`). The same bill for several homes on the same day is one row that opens. "It's paid" writes it down for today, with Undo. Another day or amount is behind the pencil. What pays itself stands apart.
- **Kept:** one bar for each home, all to one scale: everyday costs, the loan, what was bought to last, and what's left. The colors are checked for people who don't see all of them, by day and at night, and each has its name and amount below. When a home cost more than its rent, a mark says where the rent ended. What the bar can't say is under "Good to know". What isn't in the books yet is always there, because without it the number looks too good.
- **Papers:** what went out lies on top as small sheets (`PaperThumb`), with a line for each person. The line is gold only when the owner signs next. Templates stand on a shelf by when somebody needs them.
- **Photos** are a wall, home by home. Papers, receipts, and what was deleted are folded below.
- **For rent:** who applied, in the order they came, then the photos of the ad. ypuf puts the numbers next to a name and never a check mark, because that would look like it judges people. Everybody is the same silhouette.
- **Expenses** start with where the money went, as things. Each one leads to its rows in the table, which is one tap away the whole time (`?view=table`).

### One tap deeper
- **A repair** (`RoadThere`, `Stops`): the horizon is the road, from the picture of what broke to the house. The day stands next to it like a sign, and the van is wherever it is by now. The three stops below say it in words, each with the one thing to do there. Only the next step is gold.
- **A lease** (`RentHouse`): the tenant's own front door, in the color it has on Money, with a window for each month above it. Lit is late, a blind halfway is late but paid, a blind all the way isn't in yet, and faint is still to come. Somebody who left has a gray house. The card beside it is the one that the rooms of a home have.
- **Tax time** (`TaxBox`, `TaxQuestions`): one question at a time in the same card, and a paper in the box for each answer. The lid closes after the last one.
- **What's ahead**: a road that winds down the page, with a sign for each month. On a phone it runs along the left.
- **The sticker's page**: the owner's photo of the valve comes first, or the two kinds of handles turning. Then a grid of what can break. After a tap there, only pills.

A light that goes out takes 0.9 seconds (`.porch-light`, `.month-light`), and the van needs 1.8 to drive off. That's the reward for having done it, so nothing covers it.

### House book
Plain rows on the property's page: what it is, what the label says, its age, its warranty. A repair shows the same row again (`ThingsToFix`) with "Still under warranty" in bold before anything else, because that is worth money.

### Reading a receipt
While Claude reads one, the picture dims and a band of lamplight passes over it, slowly, until the form fills in (`.reading`). With reduced motion, it only dims. What to look at twice has a lit window and a few words in its label (`DoubtMark`), and the `--selected` tint. Changing the field puts the light out. The form can be typed in the whole time, and nothing typed is written over.

### No signal
When ypuf can't be reached, the street is dark (`OnTheWay`) and offers the one thing that can't wait: taking a receipt. One sentence and two buttons, so nothing runs into the hills. What hasn't gone up yet is a list at the top of the mailbox, never a warning.

### On a phone
`PhoneInvite` is a card above the tabs, with ypuf's icon, one sentence, and two answers. It comes up twice in all: for the icon after the first receipt on a phone, and for notifications when somebody first opens ypuf from that icon (`client/invitation.ts`). Any answer is for good, and Settings has both for later. It waits while a note says what was just done, because they stand in the same place. Android adds the icon after one tap. An iPhone only lets people do it themselves, so `AddByHand` has three small pictures of its screen, where gold marks the place to tap.

A notification says what happened in its title, where in its body, and nothing else. There are few, because a phone that buzzes for everything gets muted: something that can't wait, rent that somebody else wrote down, and a signature or a no. The red number, on the icon and on the card, is how many questions the home screen asks. It's the only red that isn't an error, because phones draw it that way.

From the icon, signing in is only ever a code. A link in an email opens the browser on an iPhone, which has a sign-in of its own, and would use up the code that ypuf is waiting for. So the email has no link then, and the page never mentions one. The page waits for the code for as long as it works, also when the phone loads ypuf again in between, and the last number signs in without a tap.

### Packets
A letter to the county (`.packet`) looks the same on the screen, up to 7.5in wide. Printing keeps only the letter, in black on white at any hour. Anything around it that belongs to the screen gets `.no-print`. Each letter starts a new page, and its evidence another. Addresses stay the way the county writes them there; everywhere else, use `readable`.

### Flagged words
`mark` points out words to change: the `--selected` tint with a 2px `--danger` underline. A list beside it always says which words, why, and what to write instead, so the color is never the only sign.

### Filled in from paper
When ypuf reads a lease or a receipt, the form looks the same, and every answer can be checked. A `Field` takes an `aside`: a button that opens the page that says so over the form, and a lit window with "Check this" or "Couldn't find it". Those fields get the `--selected` tint. Next to the label on a computer, below the field on a phone. The marks go once somebody changes the answer.

### Confirm
`Confirm` opens a dialog that says what is lost. Use it only for what can't be undone; otherwise finish the action and offer Undo.

### Photos
`FileShelf` shows a home's photos as a wall of 4:3 pictures with their names, and its papers as rows below. A photo opens in `PhotoViewer`: a dark room by day and by night, so that the photo is the brightest thing in it. Swipe, use the arrow keys, or tap one in the strip. Rename, Delete, and Open the original sit below the photo, never on top of it. Pages show the small version of a photo; the viewer and anything somebody reads, such as a receipt, show the original.

Deleting a file asks nothing, because it can come back: a note says what is deleted, with Undo, for a few seconds (`JustDoneNote`, the same one that the box uses), and Files has it under Deleted for 30 days. Only "Delete for good" asks first. "Pick several" turns every photo and row into something to tick, and what can be done with all of them stays at the bottom of the screen (`PickedFiles`). What isn't picked is darker. Files that are dragged over a page darken it, and it says where they would go (`DropFiles`).

### Dialog
`DialogButton` is a small action whose form opens over the page: splitting a payment, or asking whether a cost is a repair. It gives the focus back when it closes. Offer it beside the work, and never make anyone go through it.

### Two ways to read the same money
`WaySwitch` turns totals between the owner's names and the tax form's lines. The current one is heavier with a 2px underline, like the navigation. Both ways must add up to the same money.

### Paper
Tax time prints. `.paper` holds the copy made for print, three properties to a page, and `.no-print` hides what paper can't use. Words that only make sense as a link don't print.

### Papers for tenants
`PaperSheet` draws a lease or a notice as a white sheet with dark ink, day and night, next to its questions (`.desk`). It changes while someone types. What the law wants to stand out is bold and underlined, and nothing else is. An empty answer is a line to write on, and a choice nobody made is a box to tick for each way. Never state a fact for the owner that they didn't give: what ypuf fills in comes from its records. An empty form has nothing in it, except what the owner saved for every time. A line on the paper is a button (`.paper-tap`) that leads to its question, and looks like paper until someone points at it. The notice about lawyers is on the page beside the paper, in bold, and not on the paper. "Save as PDF" draws a clean file itself (`src/shared/papers/pdf.ts`), and "Print" is the browser's. When one of the two looks changes, change the other.

### Signing
The signing pages show the same `PaperSheet`, with what each person drew or typed on their line. The tenant's page (`/sign/:token`) has one thing to do: read, then sign below the paper. It says no word about ypuf and has nothing to sell. The pad (`SignaturePad`) is white with dark ink at night, too, because the ink ends up on paper. Drawing is never needed: a typed name counts the same, for whoever can't draw. The owner's page (`/signings/:id`) starts with where it stands, in one line.

### The sign in the yard
The sheet to print (`/listings/:id/sign`) is a Letter page in black on white: two words, the code, and one line on what to do. The code is the biggest thing on it.

Whoever scans it lands in front of the same house: their own evening sky, the house as the owner's street draws it, and the sign at the curb (`PublicPage` with `house`). Then the rent, the photos to swipe through, the facts, and how the owner chooses. "Apply for it" stays at the bottom of the screen. The form is one page with one column on a phone. It only asks what the owner's rules need, and says under a field when it can stay empty.

The owner's page for an application starts with where it stands and the day to answer by, then the two buttons. The email shows word for word before it goes out (`.application-letter`). ypuf puts numbers next to the owner's rules, and never says whether somebody is good enough.

### Moving in
A list on the lease page (`MovingIn`), for the owner only. Each line is one thing to tick with a tap anywhere on it, and below it at most one link: the next thing to do, or the law that asks for it. It leaves out what these tenants don't need, and nothing on it ever shows up on the tenants' side. Once all of it is done it folds up.

What a tenant sees is as short as it can be: one paper to sign, and one look at the photos. When every photo is from the same day, the paper says the day once. On a paper, photos are small and cut to 4:3 beside each other, and a tap shows all of one as wide as the paper (`.paper-photos`).

### A PDF of the owner's own
`PdfPages` shows the PDF itself, page by page, because a phone shows only the first page of one inside a website. What ypuf adds lies on top as `PdfInk`, in dark blue like a pen, and breaks its lines in the same places as the finished file (`src/shared/papers/fit.ts`). Where someone still has to sign is a gold spot with their name (`MarkSpots`), and gray when it's somebody else's turn.

Placing boxes is one page with one tool bar: pick what goes there, tap the page, and drag. Gold boxes get words, blue ones get signed. What's selected has its choices beside the page, or at the bottom of a phone. Everything is saved a moment after it changes, so there is no save button to forget.

### Your week
`/report` and the Monday email say the same things in the same order, from one list of sections (`shared/report.ts`). Money comes first as a sentence, not as a row of big numbers. Only what's still open gets a lit window. The email uses the light colors with everything written inline, because mail apps drop stylesheets.

### Weather
The sky has the real weather over the first rental (`WeatherWatch`, `Weather`). It dulls the colors (`underWeather`) before the ink is picked, so words stay readable. Clouds, rain, and snow stay behind the words and the houses. Icicles hang from the eaves only when a hard freeze is coming. The front page always has a clear evening.

### Outside a house
`OutsideHouse` puts what happens today at the curb: a van on the day of a repair visit, a moving truck, a yard sign while an ad is up, and bins from the evening before trash day. It follows the records, so nobody turns it on. The same thing is always said in words under the house, too.

### Scenes
A page can have something of its own on the horizon instead of its drawing (`Page`'s `scene`, drawn in `scenes.tsx`), such as the mailbox that comes from the street.

### Many rentals
### One question at a time

`Ask` stands on the ground below the houses: one sentence that says it all ("Priya is 12 days late."), one line with what somebody needs to know to answer, the words that would go out, and the answer as the one gold button. "Tomorrow" puts it off. The house it's about has its name in white, the others are paler, and a phone brings it to the middle.

- **What is asked, and in which order,** is in `shared/questions.ts`. The same bill at several homes, missing receipts, or people who want the same home are one question. What has to do with one person or one visit stays alone. The wording is in `shared/question-words.ts`.
- **When** is a rule for each kind of thing, in `shared/when.ts`. "Seven more can wait" opens the rest, each with its day. A house whose question can wait is dark. What the law sets a day for can't be put off past that day, only until later today. The same goes for a question from an AI, which runs out after a week.
- **One lit window for each question** stands at the bottom, and they go dark one by one. After the last, night falls in three seconds, whatever the hour (`useNightfall`).
- What was just done, with its Undo, takes the line under the headline. Without one, that line says what got done by itself since yesterday.
- When a few of many go wrong, the ones that went through stay done and can be undone, the question goes on with the rest, and the reason stands where the second line was.
- **The way in:** a house on the street and the one on its own page are the same (`Gliding`), so it moves there and back. So is the mailbox. Whatever glides has the same frame in both places, or it would wobble on the way. With reduced motion, and with the browser's own back button, it just changes.
- **An offer** (`AnswerOffer`) is a question like any other, last in line and at most one a day. The page below has it, too, because links lead there: "HOA dues: paid on the day, three times. Should ypuf write it down by itself from now on?" A no is for good.
- `Sheet` is for a look at a list without leaving the street: over the page on a computer, from the bottom on a phone. Nothing gets typed in it.

### Pages that start with the answer

A page about one thing, such as a rental or a lease, starts with one sentence in the display face (`.sentence`): "Marcus and Priya are late with the rent, and 1 unit is empty." What it asks for stands right under it, open. The rest is folded (`Fold`), and each fold says its answer while it's closed: "Money: Made $9,827 in 2026, after everything".

- The sentences and answers are in `client/answers.ts`, with a test for each kind. They say what is, not what the section contains, and never repeat a label.
- A fold opens by itself only when somebody came for what's in it: a link to something inside, or a step that's due. Files dragged over the page open the fold that takes them.
- A fold with one section hides that section's title, because the fold has it. With several, each keeps its own, smaller.
- Rentals and Money start the same way, for all rentals together. Their rows (`Lead`) look like folds but go to a page, with an arrow to the right, and say its answer first: "Bills: Next is HOA dues, by January 3". A row and its page have the same name.
- With more than eight rentals in a group, six show at first, and every one that needs the owner, even if that's more. "Show all 16" brings the rest.

### What ypuf does by itself

`/by-itself` lists it with a switch for each (`SwitchRow`): the name says what it does ("Writes to tenants who are late"), and the line under it says when it last did, or that the owner does it. A switch saves at once, so there's no save button. On is `--ink`, off is `--border`, never gold, because nothing there needs the owner. What has no switch is one sentence at the end.

A street that won't fit keeps whoever needs something up front, and the rest sleep on the hill (`settle`, `Hillside`). A house whose light just went out stays where it is until the page opens again.

### Your year
`/year` makes a picture to save or share, 1080 by 1350. The street is the same `HouseDrawing` as on the home screen, at midnight, whatever the hour is. It says three numbers and nothing that tells where the houses are. The money comes off with one checkbox.

### The landing page
`Welcome` is where the personality goes: the full name, and one evening from top to bottom, whatever the hour is outside (`useEvening`). The sun sets while the windows go dark one by one until a single one needs your yes (`LightsOut`). Its features are houses along a street (`Walk`), and each light goes out as someone scrolls past. At the bottom it's midnight. Its class names carry their own prefixes, because every stylesheet is global.

### The demo's AI
`DemoAi` sits beside the page from 1440px, over it below that, and in a bottom sheet on phones. From 1440px the page makes room for it instead of hiding behind it. It says that it follows a script. What it did is a list of steps with checks, then its answer, then one link to where it shows.

### Link preview
`public/preview.jpg` (1200 by 630) is what messages show under a link. It says only "ypuf", because a tenant may get a link too. Keep it free of seasons.

### House on its lot
`HouseOnLot` draws every house in daylight colors. The shared `#daylight` filter tints it for the hour; lamps sit outside the filter. A parent with `.off` turns the lights out over 0.7s, window by window. The house picker removes the filter, because paint is chosen by daylight.

Ambient motion is small and slow: stars, the cat's tail, and summer fireflies. Reduced motion stops all animation and transitions.

## Do's and Don'ts

### Do:
- **Do** build new pages with `Page` and `Section`, and use the CSS variables so night works without extra rules.
- **Do** write the need, amount, and deadline in words wherever a lit window appears.
- **Do** keep controls at least 44px high, and pages working at 360px wide.
- **Do** draw new houses in daylight colors and list their `panes`, `pools`, and `eaves`, so lamps and seasons work.

### Don't:
- **Don't** put records or totals in cards. Use hairline rows.
- **Don't** set fixed colors for words on the sky, or put `--soft`, `--link`, or `--danger` text straight on it.
- **Don't** light a window for something that doesn't need the owner.
- **Don't** swear outside the home screen and the landing page. Elsewhere the name is "ypuf".
