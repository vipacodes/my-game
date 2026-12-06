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
