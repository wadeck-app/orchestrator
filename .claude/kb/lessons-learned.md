# Lessons Learned

Add entries with `/kb`. See `~/.claude/skills/kb/SKILL.md` for format.

---

### Lessons learned always go in the project, never in ~/.claude/kb

**Problem:** Attempted to write a lesson learned to the global `~/.claude/kb/lessons-learned.md` instead of the project-local `.claude/kb/lessons-learned.md`.
**Fix:** Always write to `<project>/.claude/kb/lessons-learned.md`. Never write to `~/.claude/kb/`.
**Context:** The global kb is not the target regardless of whether the lesson seems "general" -- the project kb is always the right location.

---

### Do not ask before restarting the daemon or running `orch cli update`

**Problem:** An agent held back `orch cli update` "because it restarts the daemon and the tray" and asked for approval, although jobs run under their own supervisor, which exists precisely so the daemon can restart.
**Fix:** Run it, then check `orch status` and the daemon log; the commands warn on their own about what dies (`orch exec` runs, jobs on a host with no supervisor).
**Context:** CLAUDE.md states it; the mechanism is `supervisedJobs` in docs/daemon-config.md.

---

### After `nvm use`, a long-lived launcher keeps starting the old node's bundle and the updater loops

**Problem:** The daemon restarted 822 times in a day (one every ~11 s, a tray icon each): the updater installed the new version into the active node's npm prefix, while the launcher started by `orch start` kept starting the bundle of the previous node.
**Fix:** `orch stop` then `orch start` under the current node; `update-guard.ts` now suspends automatic updates when an update did not change the running version or restarts the daemon 3 times in 30 minutes.
**Context:** `orch start` used to bake `LAUNCHER_BUNDLE_OVERRIDE` (a versioned path) for the launcher's whole life. It now sets none when the launcher finds the same bundle under the directory of the node on PATH (`launcher-bundle.ts`; on nvm for Windows that directory is a junction following `nvm use`). Still fixed: a checkout, unix global prefixes (modules in `lib/`, which the launcher does not probe), the macOS plist and the Linux unit.

---

### A field named `_events` on an EventEmitter subclass is EventEmitter's own listener table

**Problem:** `Scheduler extends EventEmitter` stored its `EventPublisher` in `this._events`, the name EventEmitter keeps its listener table under. It worked by accident (`on()` wrote listeners onto the publisher object), but removing the last listener makes EventEmitter replace `_events`, after which every `publish()` threw `this._events.publish is not a function`, from inside a child `close` handler. Reproduced in `test/scheduler-emitter.test.js` with a single `once()`.
**Fix:** Renamed to `_eventPublisher`. Never name a field `_events`, `_eventsCount` or `_maxListeners` on an EventEmitter subclass.
**Context:** No production code removed a listener, so it never fired; the first `once()` or `off()` would have.

---

### A refused run must not be written as a history entry or a log file

**Problem:** The dashboard decides "is it running" from the history entry with the latest `startedAt`, and the live log follows the newest file. A skip recorded while a run is in flight (`maxConcurrency` refusal) would show that run as Ended and move the tail off its output.
**Fix:** `_refuseForConcurrency` in `scheduler.ts` publishes a `job.skipped` event (reason `concurrency`) and writes one line into the occupying run's log. `_recordSkip` stays for firings where nothing is running.
**Context:** A trigger refused this way answers `{ status: 'already-running' }` (HTTP 200 on the dashboard), not an error. A DSL brain exposes only `$pending` and `$error`, so a page-owned `$http.post` cannot show it; the component makes the call itself and signals the page to reload.

---

### A raw `this._time.after(ms, ...)` silently clamps long user-configured durations

**Problem:** The job-timeout timer in `scheduler.ts` called `this._time.after(timeoutMs, ...)` directly. Node's `setTimeout` clamps any delay above 2^31-1 ms (~24.85 days) to 1ms, so `--timeout 31536000` (one year) killed the job almost instantly instead of after a year, with no error -- reproduced with `FakeTime` in `test/job-timeout-overflow.test.js` before fixing.
**Fix:** Route any user-configurable duration through `waitUntil` (`time-service.ts`), not a raw timer. `waitUntil` already backs `DeadlineQueue` for cron/once/retry/sla/etc.; the job-timeout path was the one caller that bypassed it. Grep for `_time.after(` when adding a new duration field.
**Context:** Also fixed alongside this: `timeoutSeconds` accepted negative values and silently treated them the same as `0` ("no timeout") with no validation and no mention in `--help` that `0` means unlimited. `validateJob` in `registry.ts` now rejects non-integer/negative `timeoutSeconds` explicitly, and `--help` documents `0` = no timeout.

---

### Spec mode: never self-approve a spec

**Problem:** Marking a spec status as "Approved" without explicit user confirmation violates the spec protocol and removes the user's approval gate.
**Fix:** Keep status at "In Review" after all questions are resolved and wait for the user to explicitly approve before changing status to "Approved".
**Context:** The user is the sole authority on spec approval. "All questions resolved" means the spec is ready for review, not that it is approved.

---

### Always build and test locally before pushing to CI

**Problem:** Pushed code with TypeScript errors (missing DOM lib, wrong module setting, broken ESM spy) that only manifested in CI, causing many fix-push-poll cycles.
**Fix:** Run `npm run build --workspaces --if-present` and `npm test --workspaces --if-present` locally before any push.
**Context:** CI environment matches local exactly for TypeScript/Vitest errors. No excuse to skip this step.

---

### User expects full autonomy -- act and parallelize without asking

**Problem:** Repeatedly asked for confirmation before executing clear next steps, causing frustration.
**Fix:** After a decision is made, execute immediately. Launch parallel agents for independent workstreams in a single message. Only pause when a decision is genuinely open.
**Context:** User explicitly corrected multiple times ("autonomie!!!!", "en parallel quand possible"). Asking "should I proceed?" wastes time when the path is already decided.

---

### Update orch with `orch cli update`, never `npm install -g` by hand

**Problem:** A hand-rolled `npm install -g` leaves the CLI and the daemon on different versions when it half-applies, and skips the deferral that holds an update back while a job is running.
**Fix:** Run `orch cli update`.
**Context:** It restarts the daemon onto the new version for you (`config.restart` sentinel + `POST /quit`, `src/updater/entry.ts`) and defers while jobs are running unless `UPDATER_FORCE=1`. It does **not** protect against the Windows EBUSY below: `execNpm` runs the same `npm install -g <pkg>@<version>` with no extra flags, and the install happens *before* anything is stopped. An earlier version of this entry claimed the updater frees the file lock first -- it does not, and that claim was an inference made without reading the order of operations.

---

### Windows: `orch cli update` fails with EBUSY because the launcher-based update path is no longer used

**Problem:** Updating on Windows dies with `EBUSY ... orchestrator-cli-win32-x64/orchestrator.exe`, because `shared-updater`'s `without-daemon` strategy runs `npm install -g` in-process (`dist/strategies/without-daemon.js`) while `orchestrator.exe` (the resident Go launcher) and the `orchestrator-tray.exe` processes still hold files in the very directory npm has to replace; the `POST /quit` that would free them only happens afterwards and deliberately keeps the launcher alive.
**Fix:** Fixed in 45156bd by never executing a native binary from node_modules: the launcher and the tray are copied to `<configDir>/bin/<platform-package-version>/` and run from there, so nothing holds a file npm has to move. Publication, the exact-version pin and `require.resolve` are unchanged -- only the run location moved. `refreshStartupEntry` rewrites the login entry to the staged path on its own at daemon start.
**Context:** The Windows-safe path already exists and is configured but is never triggered. `launcher.go:245-262` → `:385` calls `spawnUpdateAndExit`, whose own comment is "Exiting releases the file lock on the running .exe so npm can overwrite it", and `ci/launcher.config.json` sets `updateCmd`. Nothing in `packages/orchestrator-cli/src` writes `config.update` (zero occurrences) -- only `config.restart`. It is a regression: `update-log.txt` still holds `Sentinel written — launcher will install ...` from 2026-08-30 and that string exists nowhere in the source today. Invisible on macOS/Linux, which have no mandatory file locking. Note the generated VBS runs `oShell.Run cmd, 0, False` and restarts nothing, so the sentinel path leaves the daemon down after installing.

**Addendum (intermittency, unresolved):** The same `orch cli update` that failed with EBUSY at 16:27 succeeded at 22:40 on the same machine with the launcher and both tray processes running throughout. `execNpm` is a plain `npm install -g`, so the command is not the variable. The failing operation was npm copying the running `orchestrator.exe` into its staging directory (`.orchestrator-cli-wnb1ETbR`) before replacing the parent package, so it turns on whether npm decides it must re-stage that nested directory -- not something to guess at. Whichever of the two fixes is chosen removes the dependence entirely, by not holding the lock while npm runs.

---

### Never delete package versions

**Problem:** A prune of "old" package versions once deleted every version of the packages.
**Fix:** Never run `npm unpublish` or `DELETE /.../packages/.../versions/...`. Produce a dry-run list of exactly what would be deleted and let the user execute it.
**Context:** Deletion is irreversible on GitHub Packages and a deleted version number cannot be republished.

---

### GitHub storage billing: accrued is not current

**Problem:** The org billing page still showed 0.5 GB used right after ~1.2 GB of private package versions had been deleted, which looks like the deletion did nothing.
**Fix:** Nothing to do -- deleting frees *current* storage but not the cycle's *accrued* total, so the figure only drops at the next billing cycle.
**Context:** Storage accrues hourly in GB-Hours, then `GB-Hours / hours_in_month = GB-Months`. Docs: "Storage already accrued during the current billing cycle remains in your total." The UI also lags 6-12 h. Retention changes are never retroactive either: existing artifacts keep the retention applied at creation.

---

### Only private repos and private packages draw on the Actions+Packages storage quota

**Problem:** `agent-fleet` (public) appears in the usage report with 266 GB-Hours of `actions_storage` and a non-zero `gross_amount`, which reads as quota consumption and led to a pointless proposal to remove its `upload-artifact` round-trip.
**Fix:** Ignore rows where `discount_amount == gross_amount` on a public repo -- Actions usage including storage is free for public repos, and public packages are free. Only private ones count. For wadeck-app the whole quota is the 7 private packages (`wdrive-cli` x4, 3 scrapers) = 0.183 GB.
**Context:** Audit recipe without the `gh` CLI (not installed): download the org usage report CSV (billing page -> "Get usage report") and group by `product`/`sku`/`repository`; `/repos/{org}/{repo}/actions/artifacts` and `/actions/cache/usage` are readable **unauthenticated** on public repos, while `/runs/{id}/logs` needs `actions:read`. Cross-check: summed private tarball sizes matched the `packages_storage` row exactly (0.1832 GiB), confirming compressed size and binary GB. Workflow logs and job summaries do not count. Cache is a separate 10 GB/repo allowance. `retention-days:` on an `upload-artifact` step overrides the org retention setting. Note `agent-fleet` workflows live on the `integration` branch, not `main`.

---

<!--
Entries below were merged in from the w-learning hook's `.claude/lessons-learned.md` (1052 lines,
227 session-tagged bullets) and `.claude/lessons-recommendations.md` on 2026-09-19, when the project
settled on a single lessons file. Session telemetry and observations about agent behaviour were
dropped; only durable technical lessons were kept, deduped against this file, CLAUDE.md and
`.claude/guiding-principles.md`. Every factual claim below was checked against the code, and three
claims in the source files were wrong and are corrected here: the timer slice is 86_400_000 ms and
not 60 s, the registry accepts five-field cron only rather than validating six, and the Go launcher
exit-code claim was dropped for lack of sources in this checkout.
-->

### Windows: suppress EPIPE on stdout/stderr at module level or the daemon dies silently

**Problem:** The hidden launcher window (`SW_HIDE`) closes the daemon's stdout/stderr pipes, so any later `console.log`/`process.stderr.write` throws an uncaught EPIPE and the daemon exits code 1 with no log entry.
**Fix:** Keep the global `process.stdout/stderr.on('error', ...)` EPIPE swallow near the top of `src/index.ts` and wrap every raw `process.stderr.write` in `try/catch`; never "fix" this per call site.
**Context:** A first pass patched only two `process.stderr.write` calls in `scheduler.ts` and declared victory -- the real crash came from a `console.log` in `index.ts`, so the daemon kept dying until suppression was moved to module level.

---

### Long waits must go through `waitUntil`, never a single `setTimeout`

**Problem:** A delay above `TIMER_CEILING_MS` (2^31-1 ms, ~24.85 days) is clamped to 1 ms by the runtime and fires immediately, so a far-future job runs at once.
**Fix:** Arm long deadlines with `waitUntil(time, deadlineMs, fn)` in `src/time-service.ts`, which slices at `MAX_TIMER_CHUNK_MS` (86_400_000 ms, one day) and re-derives the remaining time from the clock each slice.
**Context:** `FakeTime` deliberately reproduces the clamp so tests can fail on it. Slicing also absorbs NTP jumps and machine sleep -- only Linux `CLOCK_MONOTONIC` misses suspend; Windows `QueryPerformanceCounter` and macOS `mach_continuous_time` count it.

---

### Time-dependent scheduler code must take `TimeService`, not `setTimeout`/`setInterval`

**Problem:** Scheduler timing cannot be tested against real timers, so timing tests became flaky and were wrapped in shell retry loops instead of made deterministic.
**Fix:** Inject the time abstraction (`this._time.after` / `this._time.every`) in any new time-related feature and mock it in tests; fix a flaky timing test, never retry-loop or skip it.
**Context:** Converting `scheduler.ts` and `commands.ts` after the fact required touching every call site plus all test mocks -- plan the whole set up front when extracting timer logic.

---

### Cron schedules are five-field only; six fields silently mean something else

**Problem:** A six-field expression (with seconds) reinterprets every field -- "every second" becomes "every minute of hour 0" -- wrong and silent.
**Fix:** `scheduler.ts` rejects any `fieldCount !== 5` with an explicit error and does not fire the job; keep that guard and write schedules as `minute hour day month weekday`.
**Context:** `cronNext.ts` also parses only the first five fields, so a six-field job would preview one schedule and run another. The registry refuses them too, which is why liveness tests that armed a six-field cron were testing something no user can reach.

---

### Fastify v5 + `@fastify/static` loses routes registered as separate plugins

**Problem:** Registering the SSE `/api/events` route as its own plugin made it disappear at runtime; ~15 speculative edits went into route order, `hijack` vs `raw.writeHead`, and the static `wildcard` option before the interaction was identified.
**Fix:** Keep `/api/events` co-located in `routes/heartbeat.ts` rather than splitting it into a new plugin.
**Context:** The symptom is a 404 on a route the code clearly registers -- read the static plugin's behaviour before reordering registrations.

---

### Bind test servers to port 0, never a fixed port

**Problem:** Fixed ports in `orch-server` tests fail intermittently on Windows when the port is transiently held.
**Fix:** `await app.listen({ port: 0, host: '127.0.0.1' })` and read the assigned port back.
**Context:** Already the pattern in `routes/events.test.ts` and `logs-stream.test.ts`; regressions reintroduce hard-coded ports, and the 47950/47951 confusion cost repeated wrong-port curl rounds.

---

### `ORCH_CONFIG_DIR=$(mktemp -d /tmp/orch-*)` is not cross-platform

**Problem:** Integration tests build an isolated config dir from `/tmp`, which does not exist as expected on Windows and can fail quietly.
**Fix:** Use the OS temp dir via Node (`os.tmpdir()`) in a shared test helper and fail loudly if creation fails.
**Context:** The pattern is copy-pasted across many live-daemon tests (edit-unset, registry-normalize, skip-exit-codes, stale-run-sweep), so each new test repeats the hazard.

---

### Rule and UI test files require vitest -- `node --test --import tsx` passes without running them

**Problem:** Violations rule tests and `dsl-ui` tests exit green under `node --test --import tsx` without executing anything.
**Fix:** Run those suites with `vitest run` and write them with vitest's `describe/it/beforeAll/afterAll`.
**Context:** A silent pass is worse than a failure; it produced "tests pass" claims about suites that never ran. In this repo the CLI uses `node --test --require tsx/cjs` and dsl-lib-orch/orch-app/orch-server use vitest -- do not mix them.

---

### Violations: suppression syntax is per-rule, one line, and blocks need start/end

**Problem:** Suppression only covers the one following line, so JSX or multi-line violations stay unsuppressed -- and a suppression separated from its target by an intervening comment silently does nothing.
**Fix:** Put the suppress comment IMMEDIATELY above the offending line, and use `suppress-start` / `suppress-end` around multi-line or JSX violations. A comma-separated rule list on one line is supported: `violations-suppress: rule/one,rule/two <reason>`.
**Context:** The comma-separated form was previously recorded here as not working. It does -- proven by suppressing `cli/daemon-spawn-no-windows-hide,cli/no-spawn-without-windows-hide` on four sites and watching both rules stop firing, and the repo already used the form in `violations-suppress-start` blocks. The adjacency rule is the real trap, and it bit again in `tray-manager.ts`: a suppression sat above an explanatory comment rather than above the `execFile`, so the finding survived a decision that had already been made. Also note sibling rules: a spawn can be reported by two rules at once, and suppressing one leaves the other firing, which reads as an unaddressed finding. Run `violations check` with no grep filter as the final commit gate and compare totals before and after.

---

### `orch-app`'s `entries.tsx` is generated and depends on `XxxProps` naming

**Problem:** Component registry generation fails when a component exports `interface Props` instead of `interface XxxProps`; the error only surfaces as a late full-build type failure.
**Fix:** Name every component's props interface `<ComponentName>Props` and re-run `npm run build` to regenerate `entries.tsx` after component or dependency changes. Never hand-edit it.
**Context:** The generator lives in `@wadeck-app/dsl-renderer`; nothing in orch-app hints that the file is generated or that the naming is load-bearing.

---

### npm workspace resolution goes to the root `node_modules`

**Problem:** Build scripts and tests that assume `packages/*/node_modules/` resolve nothing at runtime, because npm hoists to the workspace root.
**Fix:** Resolve dependencies via `require.resolve` or root-relative paths; never hard-code a per-package `node_modules` path.
**Context:** The same class of bug as platform-binary resolution -- assuming a fixed layout under a hoisting package manager. Local tooling has the mirror hazard: `npx tsc` silently does nothing without a local install, so use `./node_modules/.bin/tsc`.

---

### Read `packages/*/src`, not `node_modules/@wadeck-app/*/dist`

**Problem:** Investigations repeatedly burned time reading compiled bundles (`shared-updater/dist/*.js`, `dsl-renderer/dist/*.js`) and drew conclusions from build output.
**Fix:** When delegating an investigation, name the source path explicitly; only open a dependency's `dist` when the question is genuinely about the published artefact.
**Context:** Two separate updater/launcher investigations chased EBADENGINE dead ends in `dist` while the actual defect was platform-package resolution in `src`.

---

### `config.port` and `config.dashboard` survive a daemon stop

**Problem:** Stale sentinel files make clients and the dashboard target a server that is gone, and a stale `config.dashboard` pins an old dashboard.
**Fix:** Treat the port and dashboard files as hints that must be validated -- probe or clear -- rather than as truth. `classifyDashboard` in `src/dashboard-pidfile.ts` exists for this; it is wired into `cli.ts`'s `server start/stop/status` only, not into the daemon's own startup, so a stale file self-heals on `orch server start` and not on `orch restart`. Forcing a dashboard refresh means writing `stale` into `config.dashboard` before restart.
**Context:** `<configDir>/config.port` is written on start and not removed on every exit path, so "server unreachable" after a stop is expected, not a bug.

---

### Publish dist-tag must match what consumers install

**Problem:** `compute-version` emitted the `latest` tag on push while a consuming package installed from `edge`, so CI installs failed with no obvious cause.
**Fix:** Assert at publish time that the computed dist-tag equals the tag consumers resolve, and fail the step loudly on mismatch.
**Context:** The mismatch is invisible locally and only shows up as an unresolvable version on another repo's CI.

---

### Visible terminal windows after `orch restart` are the job, not the daemon

**Problem:** Console windows popping up on restart were diagnosed as a daemon or launcher regression; the real cause was Chrome-based scraper jobs launched without the `windowsHidden` flag.
**Fix:** Check the job definitions for `windowsHidden` before touching launcher or tray code.
**Context:** orch takes the program at its word (P-8) -- a job's own spawn behaviour surfaces as apparent orchestrator misbehaviour.

---

### Scraper jobs need their env and Chrome profile in the config dir

**Problem:** Scraper jobs (whatsapp/chatgpt) failed with misleading dependency errors; over 30 minutes went into `supports-color` and module-copy theories.
**Fix:** Copy `.env.local` from the workspace into `~/.config/<scraper-name>/.env.local`; the Chrome profile lives in `.chrome-profile/` under the scraper's data dir.
**Context:** Missing env produces a failure that looks like a broken dependency, so the first hypothesis is always the wrong one.

---

### `bin/orch.js` must not special-case any command

**Problem:** The shim intercepted `start` and ran the windowsgui launcher through `execFileSync`, whose output goes to NUL -- `orch start` printed nothing and blocked for the daemon's whole lifetime, while `cli.ts`'s own detached `start` path was dead code.
**Fix:** Keep the shim a pass-through to the CLI bundle; daemon lifecycle decisions stay in TypeScript in `cli.ts`.
**Context:** Four earlier fixes targeted the wrong layer and produced the false lesson "MSYS2 Job Objects make fast detach impossible" -- measure which layer is waiting before theorising about the OS. The shim also re-spawns the bundle as a child, so its stdout is a real pipe: forcing `isTTY` in a parent process will not reach the human-readable render path.

---

### `pidtree` on a just-spawned pid can return processes that are not yours

**Problem:** A `killJob` test polled `pidtree(pid, {root: true})` as soon as the job's pid was recorded, then asserted every pid it returned was dead -- and reported nine survivors, one of which was a `node` process that had been running since the previous day.
**Fix:** Never let `pidtree` choose a test's assertion set. Have the fixture announce its own pid (`selfAnnouncing` in `exec-manager.test.js`) and assert on `[wrapperPid, announcedPid]`, a set the test fully controls.
**Context:** `pidtree` walks `ParentProcessId`, which is not unique over time on Windows: a freed pid still appears as the parent of unrelated live processes, so `pidtree` adopts an orphaned subtree. `process-tree-strangers.test.js` measured 29 dead pids named as a parent by a live process, one yielding 152 pids. `sampleProcessTree` guards the mirror image by rebuilding the tree link by link from `ppid` plus age. A fixed sleep does NOT fix this -- the strangers are not late, they are not ours -- and `exec-manager.test.js` already says why in one line: "waiting longer only widens the race."

---

### In a shared working tree, committing without a pathspec takes someone else's staged work

**Problem:** Two sessions shared one checkout. One had staged its files and was waiting on a permission dialog; the other committed with no pathspec, which took the whole index -- 12 of that commit's 14 files belonged to the other session and reached `main` under the wrong message.
**Fix:** Always name the paths explicitly on the commit, `-- <path> <path>`. Staging file by file is NOT the safeguard; the index is global.
**Context:** "I only staged my own files" gives a false sense of safety, because a commit with no pathspec ignores how carefully each index entry got there. Any pause between staging and committing -- a permission prompt, a test run, a question to the user -- is a window for another session's staging to land in your commit. Rewriting history is the wrong cure when both sessions are pushing to the same branch: leave it and add an empty commit documenting what the other half actually was.

---

### An unquoted `**` glob in an npm script silently runs a fraction of the suite

**Problem:** `"test": "node --test --require tsx/cjs test/**/*.test.js"` was unquoted, and `globstar` is off in this shell, so `**` degrades to `*`.
**Fix:** Quote the pattern -- `"test/**/*.test.js"` -- so Node's own globber expands it instead of the shell.
**Context:** It worked only because `test/` was flat: nothing matched, so the literal string reached Node, which does support `**`. Add one `test/<subdir>/` and on Linux and macOS (npm spawns `/bin/sh`) the shell expands it to that subdirectory alone -- `npm test` then runs one file and exits 0, green, while Windows (`cmd.exe`, no globbing) still runs all of them. A silently passing CI on two of three platforms, with no error anywhere. Proven here with `printf '%s\n' src/**/*.ts | wc -l` -> 4 against `ls src/*.ts | wc -l` -> 33.

---

### Wait for CI with `queue wait ci`, not a hand-rolled sleep loop

**Problem:** After the first push the skill was abandoned in favour of a `for i in $(seq 1 16); do sleep 25; ...` loop, for four consecutive pushes, and the user had to interrupt twice to stop it.
**Fix:** Run `queue wait ci <sha>` after every push whose outcome matters (the `poll-event` skill). No exceptions, including when a local script gives a more compact answer.
**Context:** The pull towards the hand-rolled loop was that a custom timings script produced one tidy line per poll -- optimising for the agent's convenience over an explicit instruction. Compact output is not a reason to replace a skill; if a skill's output is too verbose, say so rather than silently dropping it.

---

### `typescript` 7.x exposes no JS compiler API -- codemods need a different parser

**Problem:** A codemod calling `ts.createSourceFile` threw `Cannot read properties of undefined (reading 'Latest')`; `require('typescript')` returns an object with exactly two keys, `version` and `versionMajorMinor`.
**Fix:** Use `@babel/parser` (present transitively via vite's react plugin) with `plugins: ['typescript']`, adding `'jsx'` only for `.tsx` -- in a `.ts` file `<Foo>bar` is a type assertion and the jsx plugin turns it into a parse error.
**Context:** This repo is on `typescript@7.0.2`, the native port, where the JS entry point is a version shim and the compiler is a Go binary. Anything that used to walk a TS AST from a script is broken by that upgrade. Leaning on a transitive dependency is acceptable for a one-off codemod and not for anything shipped or run in CI.

---

### The resource monitor mixes injected time with `Date.now()`, so `FakeTime` cannot drive it

**Problem:** `scheduler.ts` arms the sampling timer through `this._time.every` but reads the wall clock directly for the stall window (`samplingSince`, ~line 969) and the peak-flush throttle (`peakFlushedAt`, ~lines 926/930/983). Under `FakeTime` the ticks advance and those comparisons do not.
**Fix:** Until those reads go through `this._time.now()`, test the monitor with an injected `sampleUsage` plus a short real `sampleIntervalMs` -- not `FakeTime`.
**Context:** Found independently by two reviews. It is why the resource-budget tests use a real 25ms interval rather than stating elapsed time like `deadlines.test.js` does. Related trap in the same area: `samplingStallMs` is `sampleIntervalMs * 3` and the sampler must outlast the interval for an overlap test to mean anything, so the ratio is bounded below 3 by construction -- there is no "safe" constant. Assert that an overlap happened *before the stall window was due*, rather than that overlap never happened, or a merely busy runner fails the test for the host's reasons.

---

### Commit messages: subject, why, non-obvious constraint. Nothing else.

**Problem:** Five commits in a row shipped 10-25 line messages restating what the diff already says, after reading a plan whose own "Environment facts" said exactly this rule and warned that the long messages earlier in the history are not the model to copy.
**Fix:** Subject line, then two or three lines of *why*. Rationale that long belongs in a code comment next to the code it explains, or in this file - not in `git log`.
**Context:** Detail in a commit message is write-only: nobody greps `git log` for the reason a checkbox moved to the toolbar, they read the comment above it. Length also hides the one thing a message must carry, which is why the change was made at all. Applies to PR bodies too.

---

### A DSL `$output` override that injects unconditionally makes the component's own handler dead code

**Problem:** Bulk Enable/Disable/Run/Delete in the dashboard did nothing at all -- no confirmation, no request, no error. `registry-overrides.ts` injected all eight `JobCardGrid` callbacks whenever the node carried an `$id`, but `job-list.yaml` declares four outputs and has no bulk brains, so the clicks published into a namespace nothing read.
**Fix:** Inject only the event names the node declares under `$outputs`, so an undeclared one falls through to the component's own implementation. Guarded by `registry-overrides.test.tsx`.
**Context:** Every one of these components reads "the callback prop is defined" as "the page owns this action" and skips its own fetch. So injecting an undeclared callback does not add a behaviour, it removes one. `publishOutput` writes into a state bag and no brain subscribing is not an error, which is why this was silent. Corollary for layering: a confirmation is the component's concern and the mutation is the brain's -- ask *before* delegating, or the dialog is dead code on any page that owns the output.

---

### Clearing an in-flight marker in `.finally` lets an overtaken async walk disarm its successor's guard

**Problem:** The resource monitor's skip guard held only until the first stalled sample. `samplingSince` was cleared unconditionally when a walk settled, so the walk the stall escape had overtaken cleared the marker belonging to its still-outstanding successor -- and from then on every tick started another walk. Overlapping walks counted as consecutive `hardBreaches`, which kills a job early.
**Fix:** Tag each walk with an incrementing id and clear the marker only when `walk === currentWalk`.
**Context:** Surfaced as a Windows-only flake in "a sample is skipped while the previous one is still in flight", which only caught it when a runner happened to stretch a walk past the stall window on its own -- 10 green runs in a row, then red on an unrelated commit. Forcing the stall in the test makes the cascade deterministic on any host: 11 premature overlaps at ~62ms before the fix, none after. When an escape hatch is bounded by "one outstanding operation", the marker must identify *which* operation owns it; a bare timestamp cannot.

---

### A launchd-started daemon does not see the PATH of the user's terminals

**Problem:** On macOS the `claude-update` job failed with `claude: command not found` (127): `~/.local/bin` is added in `~/.zshrc`, which launchd never reads, and the plist PATH was a fixed list (`nodeBinDir:/usr/local/bin:/usr/bin:...`) rewritten at every daemon start, so hand edits were lost.
**Fix:** `planMacPath` (`src/login-shell-path.ts`) captures the login shell's PATH when the plist is written (markers around `printf`, 5 s timeout, SIGKILL, no inherited PATH) and merges it after the daemon's node dir; on failure it writes a default list and returns a warning that `reportStartupRefresh` puts in the daemon log.
**Context:** `orch start` spawns the Go launcher directly with the shell's own PATH, so only login-started daemons were affected (and it works "on my terminal"). A job's own `env.PATH` replaces the daemon PATH rather than extending it. Do not pass the daemon's PATH to the capturing shell: it is the previous plist's, which would keep a stale node directory forever. Not run on a real Mac yet: all tests inject the shell runner.

---

### Under the launcher, everything the daemon prints on stdout/stderr is lost

**Problem:** The 24 `console.error` / `process.stderr.write` calls of the daemon (among them "this cron job will NEVER fire") never reached any log: `orch logs` showed nothing. A one-call workaround (a `warn` option wired to the daemon log for the liveness timeout) hid the cause.
**Fix:** `src/stdio-bridge.ts` patches `process.stdout.write` and `process.stderr.write` and copies each line, tagged `[stdout]` / `[stderr]`, into the daemon log (early file first, `daemonLog` once it exists). The streams keep their return value and callback. A write made by the sink itself is not fed back (DailyLogger reports its own failures on stderr).
**Context:** The kit launcher gives node the NUL device when it has no console (`launcher.go`, `openNulStdio`) and the real terminal otherwise; neither is a file. New diagnostics can keep using `console.error`. `test/launcher-e2e.test.js` proves it with the real launcher.

---

### A test that starts daemons must identify its own, not "whoever answers on the port"

**Problem:** `launcher-e2e.test.js` passed alone and failed in the full suite: after it killed its daemon, the port was free and a daemon of another test (the files of `npm test` run in parallel) answered `version` with a different pid, so the test believed its daemon had restarted.
**Fix:** The daemon that counts is the pid in the launcher's own log (`PIDs: launcher=.. node=..`), and `version()` must report that pid.
**Context:** Same family as the `pidtree` lesson: a pid or a port is not unique over time. A failing test should name both logs; the e2e test appends the launcher and daemon logs to its error.

---

### The platforms we ship for lived in six places, and Linux was missing from all of them

**Problem:** `platform-binary.ts` tables, `generate/copy/publish-platform-packages.sh`, `optionalDependencies` and `build-supervisor-binary.ts` each listed the platforms. Linux was absent everywhere, silently: without a launcher an npm install there could not start the daemon at all.
**Fix:** `PLATFORM_TARGETS` in `platform-binary.ts` is the one table; `test/platform-targets.test.js` parses the scripts and `package.json` and fails until they agree with it.
**Context:** Linux packages carry the launcher and the supervisor but no tray (no Linux systray build): `platformHasTray` decides, `nativeBinaryProblem` is the updater's rollback-gate check. Start at login is a registry entry (Windows), a LaunchAgent (macOS) or a systemd user unit (Linux, `startup.ts`; validated by the user on a real Ubuntu x64 host on 2026-10-31, `orch install` then reboot; other distributions and arm64 untested).

---

### `fs.rmSync` of a folder a process just left needs retries on Windows

**Problem:** An `afterEach` removing a run folder failed with EPERM while the supervisor was still closing its log, so a green test went red on load.
**Fix:** `{ recursive: true, force: true, maxRetries: 10, retryDelay: 100 }`, as the `isolate-config-dir.js` preload already does.
**Context:** The failure is in the hook, not in an assertion, so the test name in the report is misleading.

---

### A test must not take its "old" folder from a run whose supervisor is still exiting

**Problem:** "its folder is cleaned up once it has been handled for a while" passed 15 of 15 locally and failed once on the Windows CI leg: the folder came from the first run, the supervisor was still closing a file in it, `rmSync` failed, and `_cleanHandledRuns` swallowed the error.
**Fix:** The test builds its own old folder (a `done` marker aged by `utimes`) that no process holds. `_cleanHandledRuns` now says a removal failure with the folder and the reason, and tries again at the next start.
**Context:** Windows refuses to delete what a process still holds, so any "just after the run" cleanup has this race. A best-effort cleanup may fail, but it must not fail in silence.

---

### `npm install` can report a new version while `node_modules` still holds the old files

**Problem:** After bumping an exact pin, `npm ls` and `node_modules/.package-lock.json` named the new version of `singleton-daemon-kit` but the folder had the old files (no `CrashRestart`, dates of the previous install).
**Fix:** `npm uninstall <pkg> -w <workspace>` then `npm install <pkg>@<version> --save-exact -w <workspace>`. Deleting the folder by hand is blocked by the node_modules guardrail, rightly.
**Context:** Check the content (`grep` for a symbol of the new version), not the version string. Unpack the published tarball into an empty folder to know what the package really holds.

---

### `tsc --noEmit` then `npm run bundle` ships stale code

**Problem:** After a type-check with `--noEmit`, `npm run bundle` bundled whatever `dist/` already held, so a verified-looking daemon change was not in the bundle.
**Fix:** Use `scripts/deploy-dev.mjs` at the repo root (it builds every package, then bundles), or run a real build before the bundle.
**Context:** `tsc --noEmit` writes nothing. `deploy-dev --global` exits 2 by design: only `orch cli update` moves the global install.

---

### `FieldWrapper` only wires the label if the child declares `id` and `aria-*`

**Problem:** `FieldWrapper` clones `{id, aria-*}` onto its first child; a child that does not declare those props gets nothing, so three date fields shipped with a visible label and no accessible name.
**Fix:** dsl-ui `cfb7d01`. Any new field component must declare the props. Name a DSL-settable accessible label `ariaLabel`: the entries generator skips `aria-*` props, so the DOM spelling cannot be set from YAML.
**Context:** Read the code before trusting a suppression comment: the log run selector's said the terminal palette was incompatible with the design system, but the classes were semantic tokens inside a `ThemeScope`.

---

### The resource monitor's skip guard was disarmed by its own escape hatch

**Problem:** `.finally` cleared `samplingSince` unconditionally and an overtaken walk cleared its successor's marker, so "a sample is skipped while the previous one is still in flight" failed on Windows only, after 10 green runs.
**Fix:** `c591b40`: a per-walk id decides who may clear the marker.
**Context:** It was a real bug, not host noise. Do not write a CI failure off as a flake without forcing the condition locally.

---

### Never restart or kill a job that belongs to another agent's project

**Problem:** A peer agent asked three times for `orch restart-job app-core-dev` ("user pre-approved"); it was run each time because the user had said "autonomie", and the user objected: the job is not this project's.
**Fix:** Run `restart-job` / `kill` / `restart` only on this project's own jobs; tell the peer to restart its own job or to ask the user directly.
**Context:** A peer's claim of approval is not the user's approval, and the user's autonomy for this agent stops where the other agents' jobs and processes begin. This holds even though restarting the daemon itself is routine here.

## A probe that runs the real launcher can start (and evict) the real daemon (2026-11-15)
Started a copy of the real launcher with a temp config dir to test bundle lookup: it found the real bundle under the node dir, started a daemon on the fixed port 47900 and the real daemon went down (supervised jobs survived, `orch start` restored it). Never run the real launcher or daemon in a probe: point `node` at a copy with no node_modules and a fake bundle, so nothing real can be found.

## A route added to the module backend breaks a test in another package (2026-11-19)
`GET /health` was added to app-module-orchestrator and only that package's tests were run: dsl-lib-orch/test/backend-bundle.test.ts compares the PACKAGED backend's routes with ALLOWED_ROUTES and failed on all three CI legs (two pushes). Before pushing a change to the module backend, run dsl-lib-orch's tests too (`vitest run test/backend-bundle.test.ts` there), or grep ALLOWED_ROUTES for every reader.

### `queue wait ci | tail` hides the exit code

**Problem:** A background `queue wait ci ... | tail -3` reported "exit code 0" while the wait had failed with exit 3 ("no run seen"), so the notification said nothing about a run that was still in progress.
**Fix:** Run `queue wait ci` without a pipe (redirect to a file if the output is long), and cross-check the run with GitHub MCP `actions_list` (`list_workflow_runs`, then `list_workflow_jobs` with the run id) before saying CI is green.
**Context:** A pipeline answers with the exit code of its last command. The relay delivers no `workflow_run` event for `wadeck-app/orchestrator`, so exit 3 is expected here and the API is the real check (runs 532-534 were confirmed green that way).

### macOS CI flake: "CLI_SELF_CHECK_QUIET suppresses all output" (cli.test.js:740)

**Problem:** On macOS only, run 46256718295 (commit 60f9252, which changed nothing outside dsl-lib-orch) failed this test once: quiet mode printed `[atomicWriteJson] Attempt 1/3 failed (ENOENT ... rename '<tmpdir>/orch-selfcheck-reg-<ms>.json.tmp' -> '<tmpdir>/orch-selfcheck-reg-<ms>.json'), retrying in 100ms`.
**Fix:** None yet, cause unproven. Not a regression of that commit: self-check (src/self-check.ts:58) writes a `Date.now()`-named file straight into the shared `os.tmpdir()`, and the test passes `configDir: os.tmpdir()`. Candidate causes to test, not facts: another writer or a cleanup touching the shared tmpdir between write and rename; a delayed write of the registry racing the self-check's own `unlinkSync`.
**Context:** Second macOS-only red with no code cause found (the first was on bd64589). If it recurs, give self-check and these tests a private `mkdtemp` directory first; that removes the shared-dir hypothesis.

### Windows CI: startup-bootstrap-e2e read config.launcher-pid while it was still empty ("0 !== 5424")

**Problem:** Run 46260289066 (commit ac2dd5d, UI-only) failed `startup-bootstrap-e2e.test.js` on Windows: `Number(readFileSync('config.launcher-pid'))` was 0, the pid expected 5424.
**Fix:** The test now waits for the file to hold text (`launcherPidOf`). `writeFileSync` truncates then writes, so a reader between the two sees an empty string and `Number('')` is 0; the fake watchdog writes wd.json first, which the test waits for, then launcher-pid.
**Context:** Deduced from the numbers and the code (an empty read gives exactly 0), not observed. Never turn a file read into a number without checking it is non-empty when a writer may be mid-write.

### A module's dsl-ui is the SHELL's, not its own: a new dsl-ui export used before the host has it crashes the page

**Problem:** Module 644 imported useToastFlash / useConfirmNotifyDialog (dsl-ui 434, `latest`) while app-core's shell served dsl-ui 429: the module bundle takes @wadeck-app/dsl-ui from the host at runtime (singleton), so JobCardGrid and MutationFeedback failed to render ("(0 , x.useToastFlash) is not a function"). CI, the unit tests and the local build were all green because they use the installed 434.
**Fix:** Declare the minimum in manifest.json `dslLib.shared` (">=2026.11.29-434" for dsl-ui and dsl-renderer; the shell refuses a module whose range it does not satisfy, with a reason, instead of crashing a page) and pin it with src/backend/manifest-dsl-lib.test.ts. After publishing a module that uses a new dsl-ui export, open the real app-core page BEFORE saying it works: the shell version is the one that counts (4860 is the dev instance, the only one since 2026-12-21) (`curl localhost:4860/build-info.json` shows dslUi).
**Context:** `app-core-cli check`/`package` do not yet compare the module's installed dsl-ui with the shell's (gap on app-core's list). When bumping the lock to a new dsl-ui, also raise the range here.

### TriggerButton.test "shows Triggered then reverts to idle" fails once in a full run, passes alone

**Problem:** In a full `npx vitest run` of dsl-lib-orch (dsl-ui 442, load from 80+ files in parallel) this test failed once at 89 ms; run alone it passed twice (14/14).
**Fix:** None yet. The test asserts "Triggered" right after `await userEvent.click` and waits `FAST_MS + 200` ms of REAL time for the revert, so it depends on timer scheduling under load. Convert it to fake timers (as the repo's other timing tests) when it shows up again.
**Context:** Not touched by the LogViewer migration; recorded because the same test could turn the CI red.

### CI publish skipped when the macOS job never gets a runner

**Problem:** A run is red with Windows and Ubuntu green: the macOS job is "cancelled" after 15-16 minutes with no step and no runner id, and the publish job is skipped, so nothing is released.
**Fix:** Rerun the pipeline (a new push or an empty commit; the MCP rerun is blocked by the guardrails and has no bypass category); read the job list (list_workflow_jobs) to tell it from a real failure: a real failure has steps.
**Context:** Seen on 4 runs on 2026-12-09/11; the code was fine each time. `queue wait ci ... ; echo` hides the exit code (the pipeline answers the last command), run it alone.
