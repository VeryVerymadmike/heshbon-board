# לוח היחסים

Hebrew practice board for ratio, proportion and scale. Static site, no build step.

- `account.js`: login and progress on the board. `parent.html`: progress view for parents.
- `api/`: the service behind them, a Cloudflare Worker with a D1 database. Secret: `PEPPER`. Never commit phone numbers, PINs or names.
