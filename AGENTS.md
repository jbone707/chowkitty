# Chowkitty

Repo: `jbone707/chowkitty`, remote `https://github.com/jbone707/chowkitty` (public since 2026-12-12).
A prompt that names a different project gets "WRONG SESSION: this is chowkitty" and no action.

General build rules come from James's playbook, loaded globally. This file holds only Chowkitty's own rules.

## What it is

A phone-first web app for one shift at one fire station to share the cost of meals.
Each shift at each station has its own kitty and one treasurer.

## Stack

- Vite + React + TypeScript, no router library (plain hash routes in `src/lib/route.ts`).
- Money logic is pure functions in `src/lib/` with Vitest tests. Screens in `src/screens/`.
- `api/scan-receipt.ts` is a Vercel Function that reads a receipt photo with Claude
  (`claude-opus-5-5`, structured output, server-side fallback on). Needs `ANTHROPIC_API_KEY` in Vercel.
- `npm run verify` is green: typecheck, tests, copy check, build.
- `npm run build:preview` makes the static click-through preview (sample receipt, no server).

## Project rules

- **Money is whole cents everywhere** (2026-12-12, v1 build). Floats never reach the screen; every
  amount goes through `formatMoney`. Splits hand leftover pennies to the first eaters so shares add up.
- **v1 is tracking only** (2026-12-12, James). No real money moves. Settle Up records payments made
  outside the app (cash, Venmo). Stripe Connect / Issuing is planned later, not now. No platform cut.
- **A meal's kitty payback is fixed when it is saved** (2026-12-12, v1 build). Changing the shift's
  "who pays shoppers back" setting never rewrites past meals.
- **v1 keeps data on the phone (localStorage)** (2026-12-12, v1 build). Shared crew accounts
  (likely Supabase) are the next step; James enters those credentials himself.
- **Receipt reading is checked by a person before saving** (2026-12-13, James). The model fills in
  store, date, items and total; the shopper can fix the total before saving. Model text is cleaned of
  Markdown and long dashes in `receiptNormalize.ts` before it renders.
- **One question per screen, detail behind a tap** (2026-12-12, James: first preview was "way too much
  info, overwhelming"). Each screen leads with one answer and one main button; lists, history and
  settings sit behind `More` toggles.
- **Two views: treasurer and crew** (2026-12-12, James). Crew see what they owe, who cooks next, Log a
  Meal and their own paybacks. The treasurer also gets the Kitty tab, dues, spending, settings, adding
  crew and other shifts. The treasurer decides whether crew can see the kitty balance (`crewSeesKitty`,
  default off). Likewise `crewSeesRotation` (default off): when on, crew can open the whole cook
  rotation from "Cooking next shift"; when off they see only who is next. Until accounts exist, Crew > "Try the other view" switches which person this phone is.
- **Cook rotation** (2026-12-12, James). The treasurer can pick anyone out of order (Make next);
  logging a meal moves only that cook to the bottom. Each name shows times cooked this year.
  A **vendored** meal (bought at a restaurant) is nobody's turn and leaves the rotation alone.
- **Round up** (2026-12-12, James). Treasurer switch, off by default: each eater's share rounds up
  to the whole dollar and the extra is owed to the kitty (shows in Settle Up as "pays the kitty").
  Only applies when eaters pay the shopper back. Fixed per meal when saved.
- **Each shift is fully isolated** (2026-12-12, James). No treasurer or crew member sees another
  shift's or station's data, and the app has no cross-shift lists. Shared accounts must enforce this
  per shift in the database, not just in the UI.
- **Co-treasurers** (2026-12-12, James: "co host or a temp treasurer"). The main treasurer can add a
  co-treasurer with an end date (temp) or none (co-host). Full treasurer powers for that shift through
  the end date, then back to crew automatically. Only the main treasurer adds or removes them.
  Logic in `src/lib/roles.ts`.
- **Demo data is fictional** (2026-12-12). The Station 7 C Shift crew in `seed.ts` is made up.
- chowkitty.com hookup is v2.

## Glossary

Kitty (the shift's shared fund), treasurer, shift, crew, chip in, dues, settle up, cook rotation,
wrap-up. Say "pays them back", not "reimburse", on screen.
