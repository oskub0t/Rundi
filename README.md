# Rundi

Rundi plans shift rosters in the browser. You describe the shifts, the people and the rules, and it builds a roster that never breaks a rule: if a shift cannot be filled legally, it is left open and shown as open.

Rundi suunnittelee työvuorolistat selaimessa. Käyttöliittymä on suomeksi ja englanniksi.

## What it does

- **Shifts**: up to six shift types with their own times, breaks, daily staffing and required skills; exception days and Finnish public holidays.
- **People**: weekly hours, skills, which shifts and weekdays suit them, absences, day-off wishes, and rotation (free, forward, backward, long stretches or a fixed cycle).
- **Rules**: rest between shifts, weekly rest, consecutive days and nights, weekly hours. Defaults lean on the Finnish Working Hours Act (872/2019). Check them against your collective agreement before you publish a roster.
- **Roster**: edit by mouse, touch or keyboard. A shift that does not fit says why. Manual edits are locked and survive replanning.
- **Analytics**: coverage, hours against contract, fairness of nights and weekends, strain, cost, and who could step in on each day. The strain index is Rundi's own yardstick, not a medical or legal measure.
- **Excel**: export the complete plan and import it later to continue, or to start the next period. A separate export for the team leaves out wishes, absence reasons and pay. On import, only roster cells edited in Excel are read; change other settings in Rundi.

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
