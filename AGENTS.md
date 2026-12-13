# Agent notes

## Deploying

- Always commit and push every change to GitHub (`origin/main`) immediately after it is made.
- Always deploy to Vercel immediately after pushing:
  - `git add -A && git commit -m "<summary>" && git push origin main`
  - `vercel deploy --prod --yes`
- The Vercel project is `my-game` and is connected to
  `https://github.com/vipacodes/my-game`, so a push to `main` also triggers a
  production deployment.
- The app needs `DATABASE_URL` (Postgres) in the Vercel project for runtime
  data. Confirm it exists with `vercel env ls` before declaring a deploy
  healthy.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
