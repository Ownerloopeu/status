// Fails (so GitHub emails admin@ownerloop.eu) when the live page at
// status.ownerloop.eu is more than FRESH_MINUTES old. Runs after every update,
// also when the update decided not to publish (HetrixTools unreachable): a run
// that "succeeds" while the page stands still was found on 10 November 2026.
//
//   node check-fresh.mjs [address]
//
// With --publish-again (only the workflow passes it) it first tries to mend the
// one fault a new commit mends: GitHub Pages says "published" after every update
// but keeps serving an old page (26 November and 12 December 2026). It then
// pushes an empty commit, and the next update publishes from that new commit.
// At most one an hour and four in 24 hours; after that it fails as before, so
// GitHub emails. Without --publish-again it only says what it would do.
import { execFileSync } from "node:child_process";

export const FRESH_MINUTES = 30;

export const PUBLISH_AGAIN = {
  /** The automatic commit's first line: how the earlier ones are found in the history. */
  subject: "Publish again, by itself: the page stood still although every update reported success",
  /** At least this long between two automatic commits. */
  minutesApart: 60,
  /** At most this many automatic commits in any 24 hours. */
  aDay: 4,
  /** A commit this new hasn't had an update of its own yet: wait for it. */
  minutesForItsTurn: 10,
};

/** When the page last updated, from its own HTML ("var u=<milliseconds>"), or null. */
export function updatedAt(html) {
  const found = /var u=(\d{12,14})\b/.exec(html);
  return found ? new Date(Number(found[1])) : null;
}

/** null when fresh, or why it isn't. */
export function staleness(html, now = new Date()) {
  const updated = updatedAt(html);
  if (!updated) return "The page doesn't say when it last updated.";
  const minutes = Math.round((now.getTime() - updated.getTime()) / 60_000);
  return minutes > FRESH_MINUTES ? `The page hasn't updated for ${minutes} minutes.` : null;
}

/**
 * What to do about a page that is old. `published`: did this update's build and
 * deploy both report success? `earlier`: when the automatic commits were made.
 *   "not-published"  the update itself didn't publish, so a new commit mends nothing
 *   "publish"        push an empty commit now
 *   "wait"           one was pushed less than an hour ago: no new one yet
 *   "give-up"        four in the last 24 hours and the page is still old
 */
export function nextStep({ published, earlier, now = new Date() }) {
  if (!published) return "not-published";
  const minutesAgo = earlier.map((time) => (now.getTime() - time.getTime()) / 60_000).filter((minutes) => minutes < 24 * 60);
  const latest = Math.min(...minutesAgo);
  if (latest < PUBLISH_AGAIN.minutesForItsTurn) return "wait";
  if (minutesAgo.length >= PUBLISH_AGAIN.aDay) return "give-up";
  return latest < PUBLISH_AGAIN.minutesApart ? "wait" : "publish";
}

/** The automatic commits' times, from `git log --format=%ct%x09%s`. */
export function automaticCommits(log) {
  return log
    .split("\n")
    .map((line) => line.split("\t"))
    .filter(([seconds, subject]) => /^\d+$/.test(seconds) && subject === PUBLISH_AGAIN.subject)
    .map(([seconds]) => new Date(Number(seconds) * 1000));
}

const git = (...args) => execFileSync("git", args, { encoding: "utf8" });

/** Checks the live page; returns the exit code (never process.exit: after a fetch it can crash Node on Windows). */
async function check(args) {
  const address = args.find((arg) => !arg.startsWith("--")) ?? "https://status.ownerloop.eu/";
  const mayPush = args.includes("--publish-again");
  const fail = (message) => {
    console.error(`${message} See the README, "When the page stands still".`);
    return 1;
  };

  const response = await fetch(address, { cache: "no-store", headers: { "cache-control": "no-cache" } }).catch(() => null);
  if (!response) return fail("The page couldn't be reached.");
  if (!response.ok) return fail(`The page answered ${response.status}.`);
  const html = await response.text();
  // PRETEND_OLD=true tries the automatic commit on a day the page is fine (the workflow's "pretend_old").
  const pretend = process.env.PRETEND_OLD === "true";
  const problem = staleness(html) ?? (pretend ? "Pretending the page is old, to try the automatic commit." : null);
  if (!problem) {
    console.log("The live page is up to date.");
    return 0;
  }
  // Only an old page is mended with a commit, never one that doesn't say its time.
  if (!updatedAt(html)) return fail(problem);

  let earlier;
  try {
    earlier = automaticCommits(git("log", "-50", "--format=%ct%x09%s"));
  } catch {
    return fail(`${problem} The project's history couldn't be read, so nothing was pushed.`);
  }
  const step = nextStep({ published: process.env.PUBLISHED === "yes", earlier });
  if (step === "not-published") return fail(`${problem} This update didn't publish, so a new commit wouldn't help.`);
  if (step === "give-up") return fail(`${problem} An empty commit was pushed ${PUBLISH_AGAIN.aDay} times in the last 24 hours and the page is still old, so no more are pushed. It needs a person now.`);
  if (step === "wait") {
    console.log(`::warning::${problem} An empty commit was pushed less than ${PUBLISH_AGAIN.minutesApart} minutes ago, so the next one waits.`);
    return 0;
  }
  if (!mayPush) {
    console.log(`${problem} With --publish-again, an empty commit would be pushed now.`);
    return 0;
  }
  try {
    git("-c", "user.name=github-actions[bot]", "-c", "user.email=41898282+github-actions[bot]@users.noreply.github.com", "commit", "--allow-empty", "-m", PUBLISH_AGAIN.subject);
    git("push");
  } catch (error) {
    return fail(`${problem} The empty commit couldn't be pushed: ${String(error.stderr || error.message).trim().split("\n").pop()}`);
  }
  const today = earlier.filter((time) => Date.now() - time.getTime() < 24 * 3_600_000).length + 1;
  console.log(`::warning::${problem} Every update said it published, so an empty commit was pushed (number ${today} of at most ${PUBLISH_AGAIN.aDay} in 24 hours). The next update publishes from it.`);
  return 0;
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("check-fresh.mjs")) {
  process.exitCode = await check(process.argv.slice(2));
}
