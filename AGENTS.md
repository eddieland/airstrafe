# Rules for agents

`README.md` says how to run, check and play the game and what is in it. Run `npm run verify` before a push.

- **Title a pull request in words a player can read.** It goes into the message of the day in the menu as it is, without
  its number or a `feat(touch):` or `fix:` in front. Start one a player never sees with `chore:`, `ci:`, `docs:`,
  `test:`, `refactor:` or `build:`, which leaves it out.
- **The message of the day** (`src/app/notice.ts`) shows what the build read from git (`tools/changelog.ts`): merged pull
  requests only. `tools/changelog.json` says it better, by pull request number, where a title does not speak to a player,
  or leaves it out with `null`; an entry can be written before its pull request merges. The commits from before there
  were pull requests are named there by their short hash. No hash is ever shown. Vercel clones only the last commits, so
  the build fetches the rest, which works because this repository is public. A build with no git has no log and no way
  to one.
- **While the board is open nothing may start a run.** Keys and presses stop at the dialog by themselves. Input that is
  read from a device, such as a controller, has to ask first: `document.querySelector('dialog[open]') === null`.
