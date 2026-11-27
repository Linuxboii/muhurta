# Muhurta

A cron expression builder and explainer: read any 5-field schedule in plain English and see its next ten runs in the time zone you care about.

## The name

*Muhurta* (मुहूर्त) is Sanskrit for a measured span of time, and for the auspicious moment chosen to begin a task. A cron line is exactly that: the moment a job is allowed to start.

## Features

- Parses standard 5-field cron: `*`, lists `1,15`, ranges `9-17`, steps `*/5`, `0-30/10` and `5/15`, month and weekday names (`JAN-MAR`, `MON-FRI`), `7` as Sunday, `?` in the day fields, and the shortcuts `@yearly`, `@annually`, `@monthly`, `@weekly`, `@daily`, `@midnight`, `@hourly` and `@reboot`.
- Clear errors that name the field: out-of-range values, backwards ranges, zero steps, 6-field Quartz expressions, and Quartz-only `L`, `W` and `#`.
- Plain-English explanation, for example *Every 30 minutes, between 09:00 and 17:59, on Monday through Friday.*
- Next 10 run times in any IANA time zone (defaults to your device's). Daylight-saving gaps are skipped and repeated hours run once, matching how cron daemons behave. Each run shows how far away it is.
- Follows Vixie cron's day rule: when both day-of-month and day-of-week are restricted, a day matching either one runs the job.
- Visual builder for each field: every, every N, specific values (clickable grid), a range with optional step, or custom text. The builder and the expression stay in sync both ways.
- Sixteen common presets, one click each.
- The URL hash holds the expression and time zone, so a link reproduces the view.
- Light and dark themes, keyboard accessible, responsive to 375px, respects `prefers-reduced-motion`.

## Run locally

Open `index.html` in a browser, or serve the folder:

```sh
python -m http.server 8000
# visit http://localhost:8000
```

No build step and no dependencies. It's GitHub Pages ready.

## Usage

Type an expression into the large field, pick a preset, or use the builder. For `*/30 9-17 * * 1-5` in `Asia/Kolkata`, evaluated on Friday 27 November 2026 at 17:30, the page shows:

```
Every 30 minutes, between 09:00 and 17:59, on Monday through Friday.

1  Mon, 30 Nov 2026, 09:00 GMT+5:30
2  Mon, 30 Nov 2026, 09:30 GMT+5:30
3  Mon, 30 Nov 2026, 10:00 GMT+5:30
4  Mon, 30 Nov 2026, 10:30 GMT+5:30
5  Mon, 30 Nov 2026, 11:00 GMT+5:30
...
```

More explanations:

```
0 0 1,15 * MON   At 00:00, on the 1st and 15th of the month, or on Monday.
@weekly          At 00:00, on Sunday.
0 0 L * *        error: Day of month: "L" uses L, W or #, which are Quartz extensions and not part of standard cron
```

Share a schedule with a link such as:

```
index.html#cron=0+9+*+*+1-5&tz=Europe%2FBerlin
```

The engine in `cron.js` also runs under Node:

```sh
$ node -e "const H=require('./cron.js'); const c=H.parse('0 9 * * 1-5'); console.log(H.explain(c)); console.log(H.nextRuns(c, 2, 'America/New_York', Date.UTC(2026,2,7,12)).map(t => new Date(t).toISOString()))"
At 09:00, on Monday through Friday.
[ '2026-03-09T13:00:00.000Z', '2026-03-10T13:00:00.000Z' ]
```

## License

MIT, see [LICENSE](LICENSE).
