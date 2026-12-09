# Three-layer migration of dsl-lib-orch

Goal: `src/components` carries no markup, no `className`/`style`, no drawing library. Each piece that cannot be pure becomes a documented fork under `src/components/forks/`. Rules: `no-styling-in-business`, `fork-contract`, `no-duplicate-of-dsl-ui` (registered in `.violations/config.ts`; `app-core-cli check` fails on them once it can resolve them).

Backlog measured 2026-12-09 with `violations check`: 917 styling findings in 57 files (397 `className`, 130 `<div>`, 125 `<span>`, 87 `<p>`, 47 class constants, 16 `lucide-react` imports) and 1 duplicate (`NavBar`).

## Constraints

- Lock stays on dsl-ui 453 until its bump is its own item: 485 breaks 12 tests (native `title` tooltips replaced by `Tooltip`, Switch classes, button loading style).
- Not available in 453, needed by some batches: `KeyValueList`, `ListRow`, `NoticeRow`, `HighlightedText`, `SegmentedControl`, icon names on buttons, a router-aware link. Each such batch raises the manifest floor (`dslLib.shared`, pinned by `manifest-dsl-lib.test.ts`) and needs the shell on that build first.
- About 17 test files assert classes; they become role/text/`data-*` assertions in the batch that touches the component.
- `test/tag-colors.test.ts` parses `TAG_BG` out of `JobCard.tsx`; `tailwind.config.ts` safelist and `style.css` must follow the tag palette.

## Batches

Each ships alone: tests, commit, CI, `orch cli update`, browser check.

| # | Files | Check in the browser | Needs |
|---|---|---|---|
| B1 | cannot-be-read, LateMarker, TriggerBadge, NavStats, NextFireCountdown | badges on a card and a run row, empty and error states | dsl-ui 453 |
| B2 | AuditEntryIcon, AuditEntryRow, AuditList, JobFormSection, LogPageBreadcrumb | /audit, add/edit heading, log back row, light and dark | 453 (icons as nodes) |
| B3 | JobProgress, JobProgressBarCell, JobEtaCell, EnableToggle, JobToggle | running card, list columns, track colour in both themes | track colour prop, else a fork |
| B4 | DaemonStatus, JobConfigDisplay, ScheduleTimeline, JobLink, PageLink, RunLogLink | status widget, job config panel, /schedule, Run early | KeyValueList, router link |
| B5 | forks/ResourceHistoryChart, forks/RunTelemetryChart, then RunTelemetry, ResourceHistory, RunHistory | hover and focus, legend, range chips | none |
| B6 | ResourceLimitsFields, RestartFields, TagsField, TagChips, Highlighted, tag-autocomplete | new job form, tags field, restart locked/conflict | HighlightedText |
| B7 | RunningAlertDetail, RunningInlineDetail, DesignSwitcher (delete), RunningBannerDetail, FailureBanner, NavBar | running job page, failure notice, orch-app top bar | decisions below |
| B8 | JobCard, JobCardGrid, TriggerButton, LogViewer | grid and list, selection, bulk bar, tag colours, run dots, log header | StatusDotRow fork |
| B9 | JobForm | every section, validation, cron presets, env and exit-code rows | last |

## Decisions (reversible, in `.claude/session/decisions.md`)

- Design B and C of the running job, `DesignSwitcher` and their orch-app routes are deleted in B7: only design A is used by the module.
- The four tag-autocomplete variants that lost to the combobox, and `GhostInput`, are deleted in B6 (the user has not asked to keep them since D14).
- Charts go to `forks/` first (`@upstream none`); rebuilding them on `TimeSeriesChart` is a separate try.

## Asks to dsl-owner (send when the batch needs it)

Icon by name on buttons, router-aware link, key/value repeater field, tag field with suggestions (`FieldTagsAutocomplete`), floating notice stack, progress track colour prop, `data-*` on `Text`, a click-stop wrapper or a Card whose click covers only its header, a log-line renderer with local-file links.

## Done when

`violations check` reports 0 for the three rules, `app-core-cli check packages/app-module-orchestrator` passes with the rules resolved, and every batch was verified in the browser.
