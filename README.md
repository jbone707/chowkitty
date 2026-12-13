# Chowkitty

A shared meal kitty for fire house shifts. The crew logs each meal, scans the receipt,
splits it by who ate, tracks dues or chip-ins, rotates who cooks, and gets a yearly wrap-up.

## Run it

```
npm install
npm run dev        # http://localhost:5173
npm run verify     # typecheck, tests, copy check, build
```

Receipt scanning needs `ANTHROPIC_API_KEY` set where `api/scan-receipt.ts` runs (Vercel project
settings). Without it, the app asks the shopper to type the total in.

`npm run build:preview` builds a static click-through version that shows a sample receipt instead
of calling Claude.

See `AGENTS.md` for project rules.
