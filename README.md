# Rundi

Rundi makes shift schedules in the browser. You describe the shifts, and the people, and it builds a schedule that never breaks a rule: if a shift cannot be filled within the rules, it is left open and shown as open.

Rundi suunnittelee työvuorolistat selaimessa. Käyttöliittymä on suomeksi ja englanniksi.

## What it does

- **Setup in three steps**: when, who and what suits each of them, which weeks. The schedule is made straight after. A guided example shows the same on made-up data.
- **Shifts**: up to six, each with its own times and the fewest and most people it takes. Daily numbers, breaks, required skills, exception days and holidays are optional.
- **Appointments instead of shifts**: a barber, podiatrist or doctor's office gives its opening hours and how many places are open at once, and Rundi plans who is in and when. It does not take the bookings themselves.
- **People**: employees or self-employed, time off, and a week grid for what each person can't do, prefers or avoids. Someone can also have their own hours on a weekday, such as every Thursday 10–17; who is in is counted hour by hour, so those hours cover part of one shift and take a place in the next. Rotation is optional.
- **Weekly hours**: a fixed number or an agreed range such as 20–30. They are optional: without them, Rundi fills each shift up to its most people and splits the work evenly, as far as wishes and time off allow. Set hours for everyone or only for some.
- **Rules for employees**: rest between shifts, weekly rest, consecutive days and nights, weekly hours. Defaults lean on the Finnish Working Hours Act (872/2019). Check them against your collective agreement before you publish a schedule. They do not bind the self-employed, who are planned by their own availability and wanted hours.
- **Schedule**: change any shift by touch, mouse or keyboard. A shift that does not fit says why. Shifts set by hand stay when the schedule is made again.
- **Stats**: coverage, capacity utilization (planned hours against every place being taken), employee utilization (planned against agreed hours, by week and for the period), hours, fairness of nights and weekends, strain, and who could step in on each day. The strain index is Rundi's own yardstick, not a medical or legal measure.
- **Excel**: one file to share, with names, shifts and total hours only, and one backup that can be opened in Rundi again. When a backup is opened, only shifts edited on the schedule sheet are read; change everything else in Rundi.

## Privacy

There is no server. Plans are stored, unencrypted, in the browser's local storage, and a Content Security Policy with `connect-src 'none'` stops the page from sending data anywhere. Clearing the browser's site data deletes the plans, so keep the Excel export as a backup.

## Development

```sh
npm install
npm run dev     # local server
npm test        # planner, rules and Excel round trip
npm run build   # type check and production build in dist/
```

The planner is in `src/engine/` and has no UI dependencies. It runs in a Web Worker: a greedy first draft, then simulated annealing.

`npm audit` reports advisories through ExcelJS (`unzipper`, `uuid`). `unzipper` belongs to the Node streaming reader and is not in the browser bundle, and ExcelJS calls only `uuid` v4, which the advisory does not cover.
