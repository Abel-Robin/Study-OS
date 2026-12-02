# Study OS

A single-user-per-desk study app: subject sheets and topics, a focus room, groups with chat, and
an Arena layer of XP, stars, quests, bosses, badges, a shop, ranks, duels, seasons and raids.

Next.js (App Router) + React + Tailwind on top of a local SQLite file. No external services.

## Requirements

- Node 24+ (the rebuild command runs TypeScript directly through Node's type stripping; tested on
  Node 26)
- npm

## Run it

```bash
npm install
npm run dev          # http://localhost:3000
```

Production:

```bash
npm run build
SESSION_SECRET="$(openssl rand -base64 48)" npm start
```

`SESSION_SECRET` signs the desk cookie and is **required** when the production server starts —
the process refuses to boot without it. It is not needed for `next build`. Development falls back
to a fixed local secret.

Environment variables:

| Name | Default | Purpose |
| --- | --- | --- |
| `SESSION_SECRET` | dev-only fallback | Signs the session cookie. Required in production. |
| `STUDY_OS_DB` | `data/study-os.db` | SQLite file to use. |

There is no password or email. Entering a name on the landing page creates that desk (or opens the
existing one) and sets a signed cookie.

## Database

The schema lives in `lib/schema.ts` and is applied when the app opens the database. Tables are
created if missing, and older databases gain new columns through the additive-column list. Rows are
never rewritten for a schema change; only duplicate badge and superseded quest rows are removed.

### Rebuild command

```bash
npm run db:rebuild
# or against another file
STUDY_OS_DB=/path/to/study.db npm run db:rebuild
```

It applies the current schema, additive columns, indexes and the badge and quest de-duplication to
the database in place. It **keeps every student, sheet, quest and ledger row** apart from the
duplicates those unique indexes require it to remove:

- duplicate `achievements` rows for the same student and badge;
- retired pre-Arena quest rows that share a slot with a current quest;
- extra current quest rows for the same student, period and difficulty, preferring a claimed one.

The rebuild prints how many quest rows it removed. A partial unique index on
`(student_id, period_start, difficulty)` now covers every quest table, so the app cannot create a
second current quest in a slot even when two page loads race.

Stop the dev server first if you can. Back up the file before big changes: with the app stopped,
copy `study-os.db` together with its `-wal` and `-shm` files (or use SQLite's backup API).

## Arena rules

All awards are decided on the server, in the same transaction as the action that earned them.
Quest claims re-check their metric inside the paying transaction. Caps are part of the award, not
the UI.

### XP

| Action | Reward |
| --- | --- |
| Topic moved to Done | 10 |
| Topic moved to Done from Revision | 15 |
| Whole sheet finished | 50 |
| Focus minute | 1 (session capped at 240 minutes) |
| First study action of the day (focus session or topic move) | 5 |
| Daily quest | 20 |
| Weekly quest | 75 |
| Monthly quest | 200 |
| Boss defeated | 50 |
| Duel won | 30 |
| Weekly raid | 40 |
| Streak milestones (7/14/30/60/100 days) | 25/50/150/300/750 XP, plus 30/80/200/400/800 stars |

Topics, sheets and streak milestones pay once each. A topic can be moved back and forth without
paying its XP twice.

### Multipliers

- **Streak:** ×1.0, ×1.1 from 7 days, ×1.2 from 30 days. Applies to every XP grant.
- **Combo:** ×1.0, ×1.1 from 2 days, ×1.2 from 3, ×1.3 from 5, ×1.5 from 7. The combo advances
  only when a **daily** quest is claimed, and a missed day resets it to one. Until that next daily
  claim, a lapsed combo is worth ×1.0 and is hidden.
- The combo multiplies **quest claim XP only** (daily, weekly and monthly claims). It does not
  touch focus, topic, sheet, boss, duel or raid XP.
- Streak and combo stack, capped at **×2.0**, with normal rounding.

### Daily cap and banked XP

XP is capped at **300 per day**. Anything clipped by the cap is not lost: it goes into `xp_bank` and
is paid on a later day when there is room, oldest first. A partial payment leaves the rest queued.
Quest cards warn before a claim that would be clipped and say how much will be banked.

### Stars

- 1 star per 10 granted XP from focus, topics and sheets — maximum 30 such stars per day.
- Fixed rewards: daily quest 5, weekly 20, monthly 40, boss 25, raid 20, duel 30, badges 15/40/100.
- Daily reward cycle: 5, 5, 10, 10, 15, 15, 30 stars.

### Quests

- Three dailies drawn from a pool of twelve, seeded by the date, one per difficulty band.
- Three fixed weeklies and three fixed monthlies.
- A quest can be claimed once per period; the claim button alone never grants anything.

### Other systems

- **Bosses:** one per sheet. HP is 100 per topic, and each finished topic takes 100 off; finishing
  all topics defeats it once.
- **Badges:** eight visible tracks with three tiers each, plus three hidden ones that reveal
  themselves when earned.
- **Daily reward:** seven-day cycle, one claim per day.
- **Duels:** seven-day XP race inside a group, settled lazily when the window closes; a tie pays
  nobody.
- **Seasons:** eight weeks, twenty tiers of 250 season XP, numbered from the calendar.
- **Prestige:** at level 50, spend 5 stars to reset XP and keep the badge (max 5). Undo is open for
  seven days and restores the exact XP plus anything earned since.
- **Raids:** one per group per ISO week. The goal is **5 finished topics per current member** and is
  recalculated whenever the group's membership changes. Each member who finished at least one topic
  can claim 40 XP and 20 stars once.

### Hiding the game

Settings → **Hide game elements** removes the Arena tab, its routes, the Focus quest board, the
group raid card, XP/star surfaces and the daily nudge. Direct Arena URLs redirect to the dashboard.
Study features keep working unchanged.

## Where to tune

| File | Numbers |
| --- | --- |
| `lib/gamification.ts` | Combo tiers, multiplier cap, raid topics-per-member and reward |
| `lib/arena-quests.ts` | Quest rewards, pools and targets |
| `lib/prestige.ts` | Prestige level, star cost, max count, undo days |
| `lib/award-service.ts` | Daily XP cap, focus XP rate, star rate and daily star cap, streak tiers |
| `lib/seasons.ts` | Season length and tiers |
| `lib/shop.ts` | Item prices, streak freeze price and limit |
| `lib/badges.ts` | Badge tracks and tiers |

## 375px click-through: Arena surfaces

Check at a 375×667 viewport (DevTools responsive mode), signed in with real data (a sheet with
mixed topic states, some quests claimed, at least one group). Run it twice: normally and with
**Hide game elements** on.

Cross-cutting checks for every screen:

- [ ] No horizontal scrolling; every card and pill stays inside the width.
- [ ] Long display names, sheet titles and boss names truncate instead of pushing buttons off.
- [ ] Buttons remain easy to hit (roughly 40px tall) and never sit under the bottom bar.
- [ ] Bottom bar keeps its five slots (Dashboard, Sheets, Groups, Arena, More); Arena disappears
      with the game hidden.
- [ ] Numbers use tabular figures and do not wrap mid-value.
- [ ] Focus rings are visible on every button, input and summary.

### `/arena` — home

- [ ] Header card: avatar, name, title, level/rank and prestige line wrap cleanly; the streak,
      combo, ×XP and star pills wrap into rows without overflow.
- [ ] Level bar and its two labels stay on one line each.
- [ ] Prestige card (level 50 or undo window): button and the "until" note stack, not clip.
- [ ] Four tiles become a single column, values readable, hint lines wrap.
- [ ] Daily reward: seven day cells fit across 375px; stars are legible at ~40px wide.
- [ ] Focus chart: seven bars with labels, no horizontal scroll.
- [ ] Sheets in play: progress bars and counts stay aligned.
- [ ] Boss board cards stack; boss names and HP bars fit.

### `/arena/quests` — board

- [ ] Daily, weekly and monthly sections stack; section labels and period dates wrap.
- [ ] Each quest card: description, +XP / +stars pills, progress bar, 1/3 style count and the claim
      button all fit; the button is not squeezed off the card.
- [ ] A capped claim shows the banked warning above the button and reads in full.
- [ ] After claiming, the receipt ("Credited … XP … banked for tomorrow") wraps inside the card.
- [ ] Disabled/states are distinguishable without colour alone (text says Claimed/Finished).

### `/focus` — timer and shared board

- [ ] Timer, start/pause controls and session summary fit; no control overflows.
- [ ] The same quest board renders correctly here (same checks as above).
- [ ] Streak achievement row wraps.
- [ ] With game hidden, the timer works and no quest, XP or streak card is present.

### `/arena/progress` — bosses and mastery

- [ ] Boss cards stack; HP numbers and state labels fit.
- [ ] Mastery map paths scroll vertically only; node titles truncate; the status popover opens
      within the viewport (including the last topic on the page).
- [ ] Exam-date footer wraps without overflowing.

### `/arena/ranks` — groups, duels, seasons

- [ ] Rank rows: place, name, hidden chip and XP fit on one line; long names truncate.
- [ ] Duels: VS name, dates and XP comparison wrap; Accept/Decline stack side by side.
- [ ] Challenge select and Send button stack at 375px; the select is not wider than the card.
- [ ] Season bar, tier line and standings fit; "Your place" pinned row stays readable.

### `/arena/shop`

- [ ] Item grid becomes one column; previews keep their size and text does not overlap prices.
- [ ] "Wearing:" line wraps instead of running under the stars pill.
- [ ] Buy/Equip buttons stay on the card and reflect "Need stars" without colour alone.
- [ ] Streak-freeze row stacks its text and price/button cleanly.

### `/arena/collection`

- [ ] Look slots stack; equipped names truncate.
- [ ] Badge cards and tier chips wrap inside the card.
- [ ] Trophy rows wrap the taken date below the name rather than clipping it.
- [ ] Hidden badge placeholders match the height of real cards.

### `/groups/[id]` — raid card

- [ ] Raid header, goal text and the progress/claim pill wrap; the claim button stays visible.
- [ ] Progress bar and the "topics to go / you finished" line wrap.
- [ ] Member contribution rows show name and count without colliding; long names truncate.
- [ ] With game hidden, the raid card is gone and chat/members are unchanged.

### `/settings` — hide game

- [ ] The checkbox, long explanation and Save button fit; the label text wraps beside the box.
