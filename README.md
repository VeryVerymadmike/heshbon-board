# לוח היחסים

Hebrew practice board for ratio, proportion and scale. Static site, no build step.

- `account.js`: login and progress on the board. `parent.html`: progress view for parents.
- `api/`, `lib/`: the service behind them, on Vercel with a Neon database (`DATABASE_URL`). `tests/` runs it locally. Never commit phone numbers, PINs or names.
