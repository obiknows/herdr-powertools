# Agent Usage

How much of the AI agents' limits is used, whether each will last the week, and where the usage went: for Claude Code, Codex, Antigravity, and Cursor, on this Mac and every connected machine. Cmd+Shift+U opens it (or "Usage" in the command palette), and a widget above Spaces shows the same readings at a glance.

![The Usage dialog: a forecast and ruler for each agent, two weekly charts, then projects, models, sessions and a year calendar](images/usage-whole.webp)

*The Usage dialog. Every project, session and figure in the picture is made up.*

Tokens are the unit everywhere: input, output, cache write and cache read together. Dollars are a side figure: Claude Code's own cost for Claude, and an estimate from OpenAI's API prices for Codex, marked with "≈".

## Will it last

- **Weekly forecasts.** Each agent with a weekly reading gets a note with a colored left border showing how close the limit is to running out. It gives the expected usage at reset, when the limit will run dry, or when a dry limit resets. The second line gives the daily budget or a recent surge in usage. In the week's first usable day, what was used so far counts as a whole day's use, and the second line says so: early in the week the forecast can be far from 100% while the ruler is already past its even-pace line. The two forecasts sit side by side from 900 px and stack on narrower panels. Each weekly run-out time is rounded to the same half hour on the ruler, chart and sidebar.
- **A ruler for each limit:** the weekly limits (Claude, Codex, Antigravity, then Cursor), then shorter windows such as five hours when there is a reading. Its length is the limit: the colored segments are what each project used (Claude/Codex), the hatch is what this pace will still burn, the line is where an even pace would be now, and the ticks are the midnights (the hours, in a short window). Antigravity and Cursor show limit rulers without project token segments in this pass.
- **The weekly charts:** one for each agent with a reading, side by side from 900 px of width and taking turns below it. Each chart shows the recorded usage, an even pace and the projection at the week's average pace. When recent readings show a rise of at least two percentage points over at least 20 minutes, a second dashed line shows when that pace would hit 100%. It appears when the limit would run out within eight hours of the latest reading and before the weekly reset. The weekly average counts usable time from 08:00 to midnight. Nights are shaded.
- **Burning now:** under each chart, the projects that used that agent in the last hour, with their tokens and their share of the limit an hour, sessions outside Herdr included. Its heading says what 1% of that week costs.

## Where it went

- **Range:** 24 hours, 7 days, 30 days or everything on record (`1` to `4`), with the range's tokens, their split, the dollars, and the change against the period before.
- **Projects:** tokens, cost and share, with a sparkline. Click a row to filter the page to that project; click the name of a project that is open to go to its space. A project keeps one color on the whole page.
- **Bars and biggest sessions:** the range by day (or hour, or week), stacked by project, and the sessions at or over the range's average.
- **Models and machines:** tokens and cost by model, in a group for each agent that folds, and by machine. A machine's dev containers are listed under it.

## The year

A calendar of the last twelve months, the busiest day, the active days and the longest streak, and the highest recorded usage in each earlier week. The bars are green, amber from 85%, and red at 100%. If Codex briefly reports a later reset date and then returns to the original window, that temporary window is left out.

## The sidebar widget

Above Spaces, each agent gets a row for its most urgent limit. The shared note below the bars shows the most urgent forecast, or “both will last” / “all will last” when every shown agent has room and none shows a recent surge. Hover a row to preview that agent’s note. Moving the pointer away restores the summary. In the collapsed sidebar, hover a logo and percentage for its reading. Click the readings to open the dialog. The widget updates whenever the dialog finishes collecting. It also checks Claude's limits (and light Antigravity/Cursor polls) every minute and Codex's session file every five while Herdr is active. Cursor’s API answer is TTL-cached so the minute tick stays cheap. Click the refresh icon next to the working-agent count at the right end of the bottom row to check immediately.

## Keys

`1` to `4` choose the range, `r` reads again, `h` [hides names](hide-names.md), and Escape clears the project filter, then closes. `cmd-shift-u` is in `keys.json` under `global` (`mod.open:agent-usage`). More commands can be bound: `agent-usage.refresh`, `agent-usage.day`, `agent-usage.week`, `agent-usage.month`, `agent-usage.all`, `agent-usage.names`, `agent-usage.claude`, `agent-usage.codex`, `agent-usage.antigravity` and `agent-usage.cursor`.

## Where the figures come from

It only reads local files for Claude and Codex. **Cursor is the one network exception:** a local access token calls Cursor’s DashboardService / auth usage API. Antigravity stays local (IDE sqlite or a statusline cache).

- **Usage:** Claude Code's transcripts and cost records (`~/.claude/projects`) and Codex's sessions (`~/.codex/sessions`), read by one Node script, `packages/agent-usage/mods/agent-usage/collect.mjs`. It needs `node` 18 or later (22+ recommended for `node:sqlite` when reading IDE databases), and uses ripgrep when there is one.
- **Limits:** Codex's come from its own session files, leaving out a sub-agent's copy of its parent's history (old readings, stamped anew) and a model's own limit such as Spark's; a reading 3 points or more lower is believed, as a reset, once another 10 minutes later is as low. Claude's come from the file my statusline writes, `~/.claude/statusline/.usage-cache.json`: without one there is no Claude limit, and the usage still shows. Every Claude Code session writes that file with the reading of its own last reply, so a session left idle puts an older, lower one back. A reset of the limit inside the week shows as soon as the statusline sees it, when the file keeps each session's last reading (`week.seen`); without that, a lower reading is believed once the file has said it twice, at least ten minutes apart, with nothing higher in between. Antigravity's come from `antigravityUnifiedStateSync.userStatus` in the Antigravity IDE `state.vscdb` (or `~/.local/state/herdr-usage/antigravity-statusline.json`); freshness is whatever the IDE/CLI last synced. Cursor's come from `api2.cursor.sh` with `cursorAuth/accessToken` from Cursor’s `state.vscdb` (Keychain on the real home as fallback); fail closed to no reading.
- **Other machines:** the same script runs there through Herdr, with nothing installed. A machine that fails, or has no `node`, is shown as unreachable.
- **Dev containers:** read through `docker`, and counted as their project's.
- **History:** Claude Code keeps its transcripts for 30 days, so the day totals are kept in `~/.local/state/herdr-usage/` on each machine, with each weekly window's readings (`claudeWeeks`, `codexWeeks`, `antigravityWeeks`, `cursorWeeks`).
- **Codex prices:** the table `CODEX_PRICES` in `collect.mjs`, with the day it was fetched. A model not in it shows "no price".

The dialog reads again every 5 minutes while it is open and Herdr is the active app, every 2 while an agent works.

---

[Back to the README](../README.md)
