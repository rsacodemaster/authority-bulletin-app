# Working agreement

- **Issues:** every matter is a GitHub issue. Open one when work is requested or a problem is found (labels: `enhancement`, `bug`, `i18n`, `data`, `layout`, `blocked`, `question`); close it, with a "Released in X" comment, once the change is pushed. Commits reference the issue number.
- **Changelog:** `CHANGELOG.md` is updated with every change, in the same commit ([Keep a Changelog](https://keepachangelog.com/en/1.1.0/), semantic versions).
- **Data and privacy:** do not commit credentials, `.env` or `.claude/`; use the GitHub no-reply address for commits.
- **Checks before a commit:** `npx tsc --noEmit`, `npm run build:client`, and export a sample PDF (Hebrew, plus a second language when text changed).
