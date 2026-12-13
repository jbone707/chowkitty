# Chowkitty checklist

## Finish line

v1 is done when: a treasurer can run one shift's kitty on their phone (meals, splits, settle up,
dues or chip-ins, house costs, cook rotation, wrap-up), receipts read with Claude on the deployed
site, and `npm run verify` is green on the merged commit.

Left: deploy to Vercel with the API key (James), check receipt reading on a real receipt.
Parked: Stripe, chowkitty.com hookup (v2).

## Items

1. [x] v1 scaffold, six screens, money math with tests (2026-12-12, PR from `v1-app`).
2. [~] Receipt reading with Claude: built and unit tested; needs the key in Vercel and one real receipt.
3. [ ] Deploy: Vercel project on this repo, `ANTHROPIC_API_KEY` set, staging and production URLs.
4. [~] Shared crew accounts: sign-in, one shift's books shared across phones, invite link.
   2026-12-13: Supabase project made, 0001 and 0002 applied and checked, app built; James signed
   in on the preview and runs Station 5 A Shift as treasurer (PR from
   `claude/project-thread-n9idl3`). Left: two-phone walk on the preview; Resend on chowkitty.com
   so invites reach people outside the Supabase team. 0003 (find people by name, general invite)
   applied 2026-12-13 by James, checked read-only (hash c052ea6c0b83), search tried on the preview.
