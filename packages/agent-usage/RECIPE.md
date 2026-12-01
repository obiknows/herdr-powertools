# Agent Usage

See whether Claude Code, Codex, Antigravity, and Cursor will make it to their next reset. The sidebar shows their weekly limits at a glance. The larger view shows which projects spent the tokens and which are spending them now.

![Weekly limits and the projects using them](preview.png)

## What you see

Put a 62 px widget above Spaces. In the dialog, lead with a forecast for each agent with a weekly reading. Give each a left border in its risk color. Place the forecasts side by side from 900 px and stack them below that width. Give each limit a ruler with colored project segments, a pace marker and a hatched projection. Place weekly charts for agents with a reading side by side from 900 px (Claude, Codex, Antigravity, then Cursor) and switch between them below that width. Follow them with project, session, model and machine breakdowns and a year of daily cells. Antigravity and Cursor contribute limit readings in this pass; their project token burn is not collected yet.

## How it behaves

On either weekly chart, add a second dashed line when recent limit readings project that usage will reach 100% within eight hours and before the reset.

Hover either widget row to show its forecast in the shared bottom line. On pointer exit, restore the most urgent forecast or the joint “both will last” / “all will last” summary. Keep the working-agent count and refresh button at the right end of that line. In the collapsed sidebar, show agents’ icons and percentages with their forecasts on hover. Click the widget's readings or press Cmd+Shift+U to open the dialog. Click the widget's refresh icon to check limits immediately. Keys 1 through 4 select the last day, week, month or all history. Click a project to filter, press R to refresh and H to disguise names. Escape clears the filter before closing. Refresh the open dialog every five minutes while Herdr is active, or every two minutes while an agent works. Apply each completed collection to the widget immediately.

## Built from

Install `mods/agent-usage/` and merge the package keys. Put `{"mod":"agent-usage","props":{"role":"side"}}` in the sidebar block. The dialog also opens from the palette. Run the Node 22+ collector through Herdr on each machine (`node:sqlite` for IDE state databases; Node 18+ still works for Claude/Codex-only paths). Read Claude transcripts and costs, Codex sessions, the Claude statusline usage cache, Antigravity IDE `state.vscdb` (or a statusline quota cache under `~/.local/state/herdr-usage/`), and Cursor’s DashboardService with a token from Cursor `state.vscdb` or the macOS Keychain. Count dev containers under their projects via Docker. Keep daily totals and weekly readings in `~/.local/state/herdr-usage/` on each machine.

**Cursor network exception:** unlike Claude and Codex, Cursor limits call `https://api2.cursor.sh` with a locally stored access token. Answers are TTL-cached in `limits.json` so the sidebar’s minute tick does not hammer the API. Fail closed to “no reading” on auth or parse errors.

**Antigravity freshness:** quota comes from the last IDE/CLI sync written into `state.vscdb` (or a statusline JSON cache). Stale until Antigravity has run recently.

## Watch out

The small widget reads limit figures directly. Keep the full collector out of its refresh loop. Keep readings monotonic within one reset window. Claude's limit needs a compatible statusline cache. Its token history works independently. Mark estimated Codex costs with ≈ and leave unknown prices unpriced. Keep the word "pace" for the even line and say the projection as "heading for N%": the projection counts at least one usable day as elapsed, so on a week's first day it can sit far under 100% while usage is past the even line, and the forecast's second line says so.

## Done when

Opening the widget shows the same run-out time as the sidebar. Selecting a project changes the totals and breakdowns. A machine without Node can be unavailable while readings from the other machines stay visible. Antigravity and Cursor rows appear when signed in / the IDE has synced; Claude and Codex stay unchanged.
