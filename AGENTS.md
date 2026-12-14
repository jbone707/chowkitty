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
- Shared crew accounts: Supabase (project `chowkitty`, org "Chowkitty"). Schema, row security and
  every write are in `supabase/migrations/`; the app talks to it only through `src/lib/cloud.ts`.
  Build settings `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (Vercel, Production and
  Preview). Without them the build runs the sample stations only, as in v1.
- `npm run db-test` runs the database checks on a throwaway local Postgres (run as the postgres
  user; start it with `pg_ctlcluster 16 main start`). It never talks to Supabase.
- `npm run verify` is green: typecheck, tests, copy check, migration hashes, build.
- `npm run build:preview` makes the static click-through preview (sample receipt, no server).

## Project rules

- **Money is whole cents everywhere** (2026-12-12, v1 build). Floats never reach the screen; every
  amount goes through `formatMoney`. Splits hand leftover pennies to the first eaters so shares add up.
- **v1 is tracking only** (2026-12-12, James). No real money moves. Settle Up records payments made
  outside the app (cash, Venmo). Stripe Connect / Issuing is planned later, not now. No platform cut.
- **Pay with free apps; Chowkitty never holds money** (2026-12-13, James approved the plan "Chowkitty:
  moving money without the fees" because card and bank fees would push crews to free Venmo, and
  treasurers must not go through a long sign-up). Each person adds their Venmo / Cash App / PayPal /
  Zelle once (How You Get Paid, `members[].pay`). Once totals are confirmed, Me shows "Pay $X" and
  the Pay screen nets it to one payment per person (`myPayments`: the kitty, or with "Usually, crew
  pay: the cook" whoever is owed). Pay with Venmo / Cash App / PayPal opens a link with the amount
  and note filled in (Venmo's format is undocumented, so the username and Copy the amount are always
  shown; Zelle has no links, only Copy). "I paid" saves a settlement with `claim` that counts at once;
  the person paid (the treasurer for the kitty) answers Got it (confirmed) or Didn't get it (the
  payment comes off and a `disputes` entry is kept). Balance > Check payments is the month-end check:
  never came, never said they paid, not confirmed yet, confirmed; each with Nudge. Logic in
  `src/lib/pay.ts`. Crew may save only their own pay usernames, their own unconfirmed claims, and
  answers to claims made to them (0004).
- **Pay reminders are web push** (2026-12-13, James: web push like his other app, iPhone and
  Android). `public/sw.js` shows them; `api/push.ts` sends them as the signed-in person who asked,
  with words built from the books (`api/push-message.ts`), never from the phone. Three kinds: totals
  confirmed (to everyone who owes), I paid (to the person paid), Nudge (treasurer to one person).
  Android shows Pay now / I paid buttons; iPhone needs Chowkitty on the Home Screen (iOS 16.4+) and
  shows no buttons, so a tap opens Pay. Needs `VITE_VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` in
  Vercel. Sign out turns reminders off on that phone only. A Capacitor app is the fallback only if
  iPhone delivery proves unreliable.
- **A meal's kitty payback is fixed when it is saved** (2026-12-12, v1 build). Changing the shift's
  "who pays shoppers back" setting never rewrites past meals.
- **Shared crew accounts** (2026-12-13, James approved; Supabase chosen for row security in the
  database, passwordless email sign-in and live updates). Each shift's books are one row in
  `public.shifts` holding the same `Shift` document v1 kept in localStorage, so every screen and
  money function is unchanged. Nobody reads a row unless `shift_members` links their sign-in to a
  person on that shift. Every write is a server function that checks the role from the books as
  they were: crew may only change receipts, menu and requests on open meals, their own hearts,
  and "I'm cooking"; co-treasurers can't change who the treasurer or co-treasurers are.
  `src/lib/sync.ts` shows a change at once, retries it on the newer copy when another phone saved
  first, keeps it while offline, and drops it with the server's sentence when refused.
  Known limit: crew can read their whole shift's document through the API (kitty balance
  included); hiding the kitty from crew is the screen's job only.
- **Sign-in** (2026-12-13, changed same day by James: emailed links were "very annoying"). Email and
  password, or Continue with Google; people stay signed in until they sign out. Forgot password
  emails a reset link; Your account has Set or change your password (older link-only accounts use it
  once). Supabase "Confirm email" is off so sign-up is instant. Sign out ends this phone only. The treasurer
  invites each person with a personal link (Settings > Crew > Invite): used once, 14 days, and
  joining links the sign-in to that name on the crew list. Taking someone off the crew list, or
  "Turn off sign-in", removes their access. Invites are optional now (see Joining below). Supabase's own email only reaches the project's team; Resend on
  chowkitty.com is next (James, 2026-12-13), and then the email can carry a code as well.
- **Stations and shifts come from a list** (2026-12-13, James: "station 1-11 and shifts A B C ...
  so if we want to do a department recap it will all be consistent"). `public.departments` holds
  the list (one department, `main`: 11 stations, A/B/C); Start Your Shift reads it through
  `start_options`, and the database refuses anything else. One kitty per station and shift. A shift's station
  and shift can't be renamed. A department recap is later work; isolation is unchanged.
- **Departments and joining, no invite needed** (2026-12-13, James: "they just get added to that
  shift ... people need the ability to change stations or shifts"). Migration 0005: the first
  department is "Santa Rosa Fire" (id `main`). Find Your Shift picks department, station, shift and
  your name: a taken shift is joined right away (`join_shift`, claims an unclaimed crew name that
  matches, else adds you as Crew); a free one is started with you as treasurer. Your account lists
  your shifts with Open and Leave, plus Join another station or shift. The main treasurer can't
  leave (`leave_shift` refuses) until they hand the job over in Settings > Crew > Make someone
  else treasurer (on a shared shift, only to someone who has signed in to it). The site is
  www.chowkitty.com (apex redirects there); Supabase Site URL matches.
- **People directory, whole department, names only** (2026-12-13, James chose it). Typing a name
  for a cover, guest, guest cook or new crew member suggests people this shift had before, then
  anyone signed in to the department (`search_people`: name and home station and shift, nothing
  else, signed-in people only). Picking one stores `personId` on the member or guest. An unknown name
  gets "Invite [first]" (treasurer only): a general invite (`invite_person`, 30 days, one use) that
  signs them up to the department and does NOT open the inviting shift's books. Every shift's books
  stay isolated; `public.people` is reachable only through those functions (0003).
- **Landing page** (2026-12-13, James: "a main website landing page ... a button that says make
  this kitty purrrrr ... make your phone vibrate for as long as youre holding the button").
  Signed-out visitors to www.chowkitty.com see `src/screens/Landing.tsx` (what it does, how it works);
  the purr button vibrates while held (`src/lib/purr.ts`) and opens Sign In as `#signin` on release
  (sliding off cancels; Back returns). iPhone Safari has no vibration, so the button and cat shake
  on screen instead. Android Chrome blocks vibration until the page has had one tap, and a finger
  still down isn't a tap yet (James's Pixel 9 Pro XL didn't buzz, 2026-12-13), so on a fresh page
  the first press "wakes the kitty" (short purr on release, a hint line, no navigation) and the next
  hold purrs throughout (`needsWake`). Sign-in opens only after a real hold (`HOLD_MS`, 0.9 s, a gold
  bar fills along the button); a quick tap just says to keep holding (James: "the second you press
  it the login appears"). Invite links, sign-in returns and the installed Home Screen app skip it. No
  contact section; a Questions section (`LANDING_FAQ`) with support@chowkitty.com sits above the last button
  (2026-12-14, James asked for a basic landing FAQ once the support address existed).
- **Help and FAQ** (2026-12-14, James: "an extensive FAQ page for users and treasurers once they are
  logged in"). More > Help and FAQ (`#help`, `src/screens/Help.tsx`), questions in `src/lib/faq.ts`
  as tap-to-open rows (`FaqList`). Treasurers and active co-treasurers also see For Treasurers, first.
  Answers describe what the app does today: a change in behavior updates its answer in the same commit.
- **Admin dashboard** (2026-12-14, James: "an admin dashboard for Gary and I. With separate logins
  from our normal ones ... track usage data ... create new departments and other stations and shifts
  ... manually reset people's passwords"). www.chowkitty.com/admin is its own page (`admin.html`,
  `src/admin/`), its own sign-in session (`chowkitty:admin-auth`), email and password only, and a
  code from an authenticator app every time (Supabase TOTP; set up on first sign-in). Every request
  goes through `api/admin.ts`, which checks on the server: the token is real (getUser), the session
  is aal2, and the account is in `public.admin_users`. Nobody becomes an admin from the app or the
  dashboard: only an insert in the SQL editor (0006). The Supabase secret key is `SUPABASE_SECRET_KEY`,
  Vercel only, Sensitive. Admins see counts, people (name, email, shifts, sign-in method) and
  departments, never a shift's books. Usage comes from `api/event.ts`: the app reports sign-in,
  failed sign-in (with the email typed), sign-up, reset asked, sign-out, errors, and a heartbeat
  every 5 minutes while open (`src/lib/usage.ts`, per-browser random device id); 30 reports a minute
  per address; kept 180 days. Password help: email a reset link, or set a temporary password shown
  once (three words and four digits). Admin accounts can't be reset from the dashboard. Every admin
  change is in Activity with its Ref. Departments: add one, change its name, station count and shift
  letters; a station or shift with a kitty can't be removed. Lost authenticator: delete the admin's
  factor in Supabase (Authentication > Users > the admin > MFA factors) and they set it up again.
  0006 ran 2026-12-14 at James's go-ahead, loaded from GitHub at 8e790c1 with a sha256 check, and was
  checked read-only (ledger hash c65a5613d5e6, six ledger rows, row security on, no table grants, anon and
  the app can't call admin functions, the server can).
- **Trust pages** (2026-12-14, James: "privacy, terms security pages links etc ... so we can submit to the
  different security sites"). Plain HTML in `public/` (privacy, terms, security, contact .html, shared
  `legal.css`), served at /privacy, /terms, /security, /contact by `vercel.json` rewrites, so scanners read
  them without running the app. Operator: "James and Gary in Santa Rosa, California"; California law,
  Sonoma County courts (James OK'd 2026-12-14). Legal text still needs a lawyer's review. Links: landing
  footer, every sign-in screen (`Frame`), bottom of More (`LegalLinks`); Create Account says signing up
  agrees to the Terms and Privacy Policy. `/.well-known/security.txt` (Expires 2027-12-14: renew before
  then), `robots.txt`, `sitemap.xml`. Site-wide security headers in `vercel.json`. The contact form posts
  to `api/contact.ts`, which emails through Resend (`RESEND_API_KEY`, Vercel, server only; without it the
  form says to email support@). A change in behavior that a page describes updates that page in the same
  commit. Claims and their evidence:
  - Shift books isolated in the database, every write role-checked: row security and functions, 0001+.
  - Receipt photos not stored: `src/lib/receipt.ts` sends, `api/scan-receipt.ts` keeps nothing.
  - Usage reports deleted after 180 days: purge in 0006. Addresses hashed: `api/event.ts`.
  - Sign out removes this phone's reminders: `turnOff` in `src/lib/push.ts`.
  - Admin needs an authenticator code every request: `api/_lib/admin-gate.ts` (aal2).
  - No restorable backups yet (Supabase free plan): the Security page says so. Change it when backups are on.
- **Sample stations stay** (2026-12-13). "Try the sample station" on Sign In (or More > Your
  account) runs the v1 sample data on the phone with no account; Preview tools exist only there.
- **Migrations** (2026-12-13). Numbered files in `supabase/migrations/`, each ending in a ledger
  insert whose hash covers the file above the marker (`npm run migration-hash -- --write` after an
  edit) and a grant assertion block. James runs them in the Supabase SQL editor. 0001, 0002 and 0003 ran
  2026-12-13 and were checked read-only (ledger hashes df22caf1d4b4, fa32d2eab796, c052ea6c0b83; row security on,
  anon has nothing). 0004 ran 2026-12-13 at James's go-ahead ("setup all of those things"), loaded from
  GitHub at 237656c with a sha256 check, and was checked read-only (ledger hash 351861304b8d; push_subscriptions
  row security on, app role can't read it, anon can't call push_targets). 0002's first run stopped on a shift typed before the list ("5" / "A") and kept
  nothing; the file now converts such rows first. Check existing rows before adding a constraint.
- **Receipt reading is checked by a person before saving** (2026-12-13, James). The model fills in
  store, date, items and total; the shopper can fix the total before saving. Model text is cleaned of
  Markdown and long dashes in `receiptNormalize.ts` before it renders.
- **One question per screen, detail behind a tap** (2026-12-12, James: first preview was "way too much
  info, overwhelming"). Each screen leads with one answer and one main button; lists, history and
  settings sit behind `More` toggles.
- **Two views: treasurer and crew** (2026-12-12, James). Crew see what they owe, who cooks next and
  their own paybacks. The treasurer also gets the Kitty tab, dues, spending, settings and adding
  crew. The treasurer decides whether crew can see the kitty balance (`crewSeesKitty`, default off).
  Until accounts exist, Crew > "Try another view" switches which person this phone is.
- **Only treasurers log meals** (2026-12-13, James: "so people dont randomly just mess with it").
  Log a Meal (and any future edit or delete of meals) is for the treasurer and active co-treasurers.
  Crew add receipts; only the treasurer closes a meal out. `#close` shows crew a short note.
- **Everyone sees the full cook rotation** (2026-12-13, James: "crew needs to see the full cooking
  rotation too"). Read-only for crew, with times cooked. The old `crewSeesRotation` setting is gone;
  only treasurers can Skip or Make next.
- **Follow a real shift** (2026-12-13, James: v1 felt "just ok, not intuitive"). Home is This Shift:
  the shift's planned meals in order (from Settings > Usual meals), the next one on top with one
  button. Each day starts with a roll call (treasurer): regulars pre-checked, covers (overtime,
  trades) added by name, optionally covering for a regular. The cook is the first person in the
  rotation who is here; a regular who is off stays on top and their cover is never asked. A
  volunteer moves down; a guest cook (rideout, first day) or a cover never touches the rotation.
  One cook for the whole shift (2026-12-13, James); the rotation moves once per shift. The
  treasurer confirms the cook (or the cook taps "I'm cooking"); only then can the cook add menus
  and receipts. Someone else can take one meal by tapping that meal; no big Change buttons.
  Who's Cooking has Day 1 / Day 2 tabs (day 2 defaults to day 1's cook). The list is the rotation,
  next up on top; the treasurer drags to reorder (pointer events, works by touch) or uses arrow
  keys. A first-day person joins the rotation (top by default) until the treasurer takes them off.
  The cook is the shopper; anyone adds a "picked something up" receipt. The cook can add the menu;
  crew can heart past meals and ask that cook for one. The treasurer closes out each meal.
- **Run Shift meals** (2026-12-13, James). Meals are grouped Day 1, then Day 2. Tap a meal for
  Who's eating: everyone working that day is ticked, one tap takes someone off, saves instantly
  (`notEating` on the planned meal; close-out starts from it). Quick add offers only the missing
  breakfast/lunch/dinner for that day (never two of one). Delete is swipe left on the row (no undo,
  no confirm); only meals with no receipts. A visible delete button is for a future desktop site only.
  "+ Add a guest" on Who's eating adds someone for that one meal (non-crew rule applies). The
  confirmed cook sees each meal's headcount, read-only.
- **Cook stays on top until the shift is done** (2026-12-13, James). The rotation list shows this
  shift's cook first ("Cooking"), then next up. The cook drops to the bottom only when every meal of
  the shift is logged or skipped (`settleRotation`, run on every save), not per meal.
- **Me tab past meals are the shift cook's** (2026-12-13, James): "Past meals by [cook]".
- **No paying until the treasurer confirms totals** (2026-12-13, James). `tour.totalsConfirmed`
  gates "You owe" and Mark paid for crew ("so far" until then). Covers' same-day dues are not held.
  The treasurer confirms on Balance; changing an amount clears it.
- **Balance tab (treasurer)** (2026-12-13, James). Tabs for treasurers: Me, Run Shift, Balance,
  More (crew keep Settle Up). Everything happens on Balance: each row has the amount (generated,
  tap to edit) and a Mark paid button; paid rows read "✓ Paid" with Undo. Mark paid asks where the
  money went: "To [name of someone owed]" or "To kitty"; with several people owed, "Split it" takes
  an amount per person plus kitty (must add up). Paying a person lowers their Needs reimbursement;
  paying the kitty raises the kitty. "Paid back" is always from the kitty. Settings > "Usually, crew
  pay" (`payThrough`) only picks which choice comes first. Settlements carry `tourId`;
  dues paid add a contribution. Me and Settle Up tell each person who to pay. A row whose amount
  differs says why ("ate 3 of 5 meals", "amount changed by hand"). Shoppers waiting to be paid back sit in their own "Needs reimbursement" section on top (James chose that word, overriding the glossary here). Unpaid people sort to the top when the screen opens (no jumping mid-tap). Leftover pennies rotate across
  the shift's meals (`pennyStart`), so everyone ends within a cent. Top: kitty overall, this shift spent, and still owed this shift (no "Owed for this shift" heading, James). Groups: Needs reimbursement, Still owes, Paid.
  A toggle up top switches This Shift / This Month (starts on the one that fits the settle
  mode); a Calendar button opens the shift calendar for another day. Current shift: every crew name with what they owe for this shift (logged meals plus receipts on
  open meals, split by plates); tap to change, saved as an `Adjustment` against the kitty.
  This Month: owed for the month vs the kitty, then each person's dues, and
  overtime/trades at the cover rate. Logic in `src/lib/balance.ts`.
- **Me tab first, same for everyone** (2026-12-13, James). Crew tabs: Me, Settle Up, More. `#` is Me for everyone; Run Shift is `#run`. "Waiting for [that shift's
  treasurer's first name] to confirm totals", from `treasurerId`, never hard-coded.
- **Shift calendar** (2026-12-13, James). Run Shift > Calendar: change this shift's dates (its
  meals and charges move with it) and look back at past shifts (`pastTours`, saved by "Start the
  next shift"; older meals group by day). Green ✓ done and paid; yellow ! someone owes or one thing
  to fix; red × two or more things to fix (meal never closed out, meal with no receipt, cover never
  paid). Payments clear the oldest debts first. Logic in `src/lib/history.ts`.
- **Add a receipt** (2026-12-13, James). Typing the total is enough; scanning is optional. A
  receipt is for all of the shift's open meals ("All meals") unless meals are picked. One receipt
  across several meals is shared by plates (how many eat each); open meals re-split as who's eating
  changes (`resplitReceipts`), closed meals keep their part.
- **Non-crew pay the same day** (2026-12-13, James). Covers and guests pay their share (or their
  set amount) straight to whoever bought the food, whatever the settle mode. Never on the tab.
- **Money rules are per-shift treasurer settings** (2026-12-13, James: "all stations do it
  different"). Settle mode: pay the cook after each meal, running tab (shift or month), or kitty
  pays. Cost mode: split the receipts, or a set amount per shift (crew rate and a higher cover
  rate; part of a shift: by days worked or full; treasurer can type any one person's amount).
  Under a set amount the kitty pays for the food, covers overage and keeps what's under.
  Settings live behind More and are never part of the daily flow. The kitty pays for meals only.
- **Cook rotation** (2026-12-12, James). The treasurer can pick anyone out of order (Make next);
  the cook moves to the bottom when their shift is done. Each name shows times cooked this year.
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

## Running totals and people not on the shift (James, 2026-12-13)
- Regulars don't pay every shift. What they owe carries over: Balance shows each regular's running total (earlier shifts plus this one), with "$X from earlier shifts". This Month has "Meal tabs, all shifts" (ate / paid this month, owes now). Me says "Includes $X from earlier shifts".
- People not on this shift (overtime, trades, guests) sit at the top of Still owes, highlighted gold with a "Not on [shift]" tag, one line per person and who they pay, including late ones from earlier shifts.
- The demo is a month of 48s (every sixth day) with 1-2 covers a day. Bump DEMO_VERSION in seed.ts when the demo changes; older preview saves are replaced on load.
- Update (James, 2026-12-13): This Shift's Still owes is this shift only; regulars' unpaid earlier shifts are on This Month ("Unpaid from earlier shifts", Mark paid there). Amounts someone owes show in red with a minus (-$12.50). Not-on-shift rows show meals and the date, not who they pay. Crew have no Settle Up tab or link: settling is the treasurer's job.
- Update (James, 2026-12-13): off-shift rows on This Shift show this shift's total and the overall total; Mark paid can pay just this shift or all. Regular rows note their overall owed; paying it is on This Month.
- Update (James, 2026-12-13): no minus sign when the words already say it's owed ("You owe $X", "Still owed", "Owed for"). Red stays. Minus only on bare amounts.
- Me tab (James, 2026-12-13): a line shows when your turn to cook is ("You're cooking this shift", "You're up next to cook", "Your turn to cook: N shifts from now"); tap to see the full read-only order with you highlighted.
- Me tab rotation line also gives a projected date ("about Jan 18"): one cook per shift, shifts spaced like the last two (default every 6th day).
- Me rotation list (James, 2026-12-13): tap a person to see the meals they cooked before, newest first, with hearts.
- Me (James, 2026-12-13): "Past meals by [cook]" sits right under the next-meal card with the I'm cooking button, for whoever is up to cook even before they're confirmed.
- This Month (James, 2026-12-13): "Who owes, all shifts" lists everyone who owes (off-shift people and regulars), even if they're on This Shift too. Mark paid there clears earlier shifts first, then this shift, so both tabs agree.

## Set amount a shift (James, 2026-12-13)
- Example station: 11 regulars, $50 a shift for both days ($25 a day by default), overtime and trades $20 for two meals. Both amounts and "how many meals that covers" are treasurer Settings.
- Covers pay per meal they're here for (coverPrice / coverMeals): $20 on a two-meal day, $30 on a three-meal day. Empty meals = old whole-shift amount.
- A cover owes their own money (James, 2026-12-13): on a set amount they pay the kitty directly. Nothing they owe touches the cook or the regular they cover for; a regular who is off pays only for days worked.
- Two sample stations: More > Crew > Saved on this phone > Sample station (Split the receipts / $50 a shift).
- More (James, 2026-12-13): "Crew and cook rotation" removed. Rotation lives on Run Shift and Me. The crew list, Add someone and Co-treasurers are a Crew section at the bottom of Settings. View-as and the sample-station switcher are under More > Preview tools (everyone sees it, so crew view can switch back).

## v1 status (James, 2026-12-13): done
v1 is a tracking-only, phone-first preview. Data stays on the phone (localStorage). Next, in order:
1. Deploy to Vercel. James adds ANTHROPIC_API_KEY there himself (never in chat or the repo).
2. Test a real receipt scan on the deployed app.
3. Shared crew accounts (likely Supabase), with each shift at each station fully isolated.
4. Real payments (Stripe) later; the chowkitty.com hookup is v2.
