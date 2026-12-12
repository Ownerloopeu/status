# Ownerloop status page

The page at **https://status.ownerloop.eu**: whether Ownerloop's QR codes, owner pages and brand dashboard are working, and their last 30 days.

How it works:

- **HetrixTools** checks each service every minute (the owner pages, the dashboard's login page, and the database through `/api/health`) and alerts the Ownerloop team by email and text message when one stops responding.
- **Every 5 minutes**, cron-job.org (account admin@ownerloop.eu) starts `.github/workflows/status.yml` through GitHub's API, with a GitHub key that can only start this project's workflows. GitHub's own timer is asked to run it every 30 minutes as a backup, but can't be relied on: in November 2026 it started a run only every 5 to 9 hours, and on 21 November 2026 the page stood still as soon as the cron-job.org job was deleted. So the cron-job.org job must stay. The workflow runs `build.mjs`: it reads HetrixTools' checks with a read-only key (the secret `HETRIXTOOLS_API_KEY`), writes one page into `site/` with `status.mjs`, and publishes it on GitHub Pages. If HetrixTools can't be reached, the last page stays up, and it warns visitors when it's more than 20 minutes old.
- **After every update**, a last step (`check-fresh.mjs`) opens the live page and fails if it is more than 30 minutes old, so GitHub emails admin@ownerloop.eu. One fault it first tries to mend by itself: when every update says it published but GitHub Pages keeps serving an old page, it pushes an empty commit with the workflow's own token (no extra key), and the next update publishes from that commit. It does that at most once an hour and four times in 24 hours, counted from the project's own history; while it waits for the hour the run passes with a warning, and after the fourth, if the page is still old, the step fails and GitHub emails. The app also checks it every night and raises an error in Sentry when it is more than an hour old (in case the updates stop altogether).
- GitHub switches off timed runs in a public project after 60 days without changes, so `.github/workflows/keep-switched-on.yml` adds an empty change on the 1st and 15th of each month.

The page holds no personal data, sets no cookies and loads nothing from other sites. Its look follows the app's DESIGN.md (Iris: Inter, the app's violet, greys, corners and badges; light only).

On a laptop:

```bash
node --test
node build.mjs --sample up
node preview.mjs
```

The samples are `up`, `down`, `maintenance` and `new`. The preview opens on http://localhost:4400.

The services and the HetrixTools checks behind them are listed at the top of `status.mjs`. A check renamed at HetrixTools shows as "Not checked" until its name is changed there too.

Inter: SIL Open Font License (`assets/Inter-LICENSE.txt`). Icons: Lucide (ISC licence).

## When the page stands still

GitHub emails that "Update the status page" failed at its check step, or Sentry reports that the status page has not updated. Look at GitHub: the project, then Actions. If the runs stopped, check cron-job.org's emails and that GitHub's timer is still on (the keep-switched-on run). If the runs go but the build step says HetrixTools could not be reached, check the HetrixTools key (see SETUP.md in the app). If the runs publish but the page stays old, look at GitHub, then Settings, then Pages. If Pages looks fine there and every deploy says success, the check step has normally pushed an empty commit by itself already (look for "Publish again, by itself" in the project's commits; since 12 December 2026). An email then means it did so four times in 24 hours and the page is still old, or the push itself failed: push an empty commit by hand once (git commit --allow-empty, then git push), and if that doesn't help either, look at githubstatus.com and write to GitHub's support. The history: on 26 November 2026 GitHub Pages kept serving the 16:01 page for about five hours although every deploy reported success, and on 12 December 2026 it took only four updates between 06:20 and 22:00; both times the first deploy from a new commit published again, after which the 5-minute updates landed as before.

To try the automatic commit on a day the page is fine: GitHub, Actions, "Update the status page", Run workflow, tick "pretend_old". It pushes one empty commit (which counts towards the four) and the page carries on.
