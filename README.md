# Lessons from book to speech · לוח היחסים

Hebrew math lessons made from a schoolbook and read aloud on a board. They teach ratio, proportion and scale, with a graded test and a page where parents follow progress.

- **For children:** short lessons on a board, read aloud, then a test.
- **For parents:** each family sees only its own children, with every answer and score.
- **Private by design:** phone numbers and PINs are kept only as keyed hashes.
- **Made with:** plain JavaScript, no build step, and Postgres (Neon) on Vercel.

Designed by [Michael Livshiz](https://www.michael-livshiz.com/), built with Claude Code.

## Code

- `account.js`: login and progress on the board. `parent.html`: progress view for parents.
- `tanakh.html`: the Bible study page, one self-contained file plus recorded clips in `audio/`, named by the hash of their words; chosen after sign-in. Its content is the `STATIONS` and `PLAN` lists and `tanakh-exam.js`; `tanakh-words.js` says when each word begins in the clips, so that scrolling moves the voice word by word. Exam answers go to the parent page; the rest of the progress stays on the phone. With `?parent` all subjects open as a sample for parents, and nothing is kept or sent.
- `science.html`: the science cards (compounds and mixtures), one self-contained file without voice. Topics hold cards, which change by swiping; each card holds steps, which change with its own back and next buttons. Its content is the `TOPICS` list, and every picture has numbered states. What was learned stays on the phone. The exam is in `science-exam.js`; its answers go to the parent page. `?parent` works as above.
- `api/`, `lib/`: the service behind them, on Vercel with a Neon database (`DATABASE_URL`). `tests/` runs it locally. Never commit phone numbers, PINs or names.
