# Monotype Team Tour Records

Records, rankings and player histories for Smogon monotype team tours: MPL, MWP, WCoP and MCL. This replaces the "Monotype Team Tour Records Compiler" Google Sheet.

All data lives in plain CSV files in `data/`. Every change to `main` rebuilds the site automatically, and no formulas need copying. If a file has a mistake, the update stops and tells you what's wrong, and the live site stays as it was.

## Adding a finished tournament

You can do all of this on the GitHub website.

1. **Add the results.** In `data/results/`, choose **Add file → Create new file** and name it after the series and edition, for example `MPL-XIII.csv`. Paste in one row per player:

   ```csv
   smogon_id,player,team,price,round,wins,losses
   468541,Azick,Mesagoza Mega Sols,16500,,8,1
   502342,Fusien,Mesagoza Mega Sols,15500,,7,2
   ```

   - `smogon_id` is the number at the end of their profile address: `smogon.com/forums/members/azick.468541/` is `468541`. Every player needs one, or the update stops and names who's missing. `player` is their current Smogon username.
   - The ID decides who someone is. If they've changed their username, just use the new one: the site switches to it everywhere and keeps the old name as an alt.
   - `price` is the auction price and `round` is the draft round. Fill in whichever the tournament used and leave the other blank, or leave both blank (as WCoP does).
   - Type names as they appear in the tournament. Capitalisation doesn't matter.
   - Spreadsheet apps can export straight to CSV: **File → Download → Comma-separated values**.

2. **Add the managers.** In `data/managers.csv`, add one row per manager, with their Smogon ID:

   ```csv
   305839,Rio Vidal,MPL-XIII,Mesagoza Mega Sols
   ```

   The ID can be left blank for a manager who also played in that tournament.

3. **Record the winner.** Add a row to `data/tournaments.csv`:

   ```csv
   MPL-XIII,MPL,XIII,Mesagoza Mega Sols,,
   ```

   The winner must match the team name in the results file exactly, since every player on that team gets a ring. If someone should get a ring but isn't on that team's list (a manager, or a player who was traded), put them in `extra_ring_holders`, separated by semicolons: `DEG; Ticken`.

   Row order in this file is the order tournaments appear on the site. If you skip this step, the tournament still shows up, at the end with no winner, and the checks page reminds you.

4. **Tier results (optional).** Add `data/tiers/MPL-XIII.csv`:

   ```csv
   player,tier,wins,losses
   Azick,SV,3,1
   Azick,NatDex,2,0
   ```

   Use the same usernames as the results file; IDs aren't needed here. Tier names must be listed in `data/tiers.csv`. Add a line there for a new tier.

5. **Commit.** The site updates within a couple of minutes. The **Actions** tab shows the result. A red ✗ means something needs fixing, and the run's summary says exactly which file and line.

## Other changes

| To… | Edit |
| --- | --- |
| Rename someone between tournaments, or link an alt | `data/aliases.csv`: add `old name,new name`, which is enough even if they've been renamed before |
| Add a Smogon ID for someone from an older tournament | `data/smogon-ids.csv`: add `smogon_id,player`. For a second account, add another row with the same player; the first is the one linked |
| Add a new kind of tournament | `data/series.csv`: add a row with a short id (no `-`), a full name, whether to show price and draft-round columns, and its colour (like `#d7192a`). Then add tournaments as above, e.g. `MSL-I.csv`. |
| Add or fix managers | `data/managers.csv`: one row per manager with `smogon_id,manager,tournament,team`. The team must match a team in that tournament's results file. Managers of the winning team get a ring even if they didn't play. |
| Fix a result | Edit the row in that tournament's results file |
| Change the editors, links or history on the About page | `data/about.json` |
| Switch scoring | `data/settings.json`: `"scoring": "sheet"` keeps the original spreadsheet's formula; `"wilson"` uses the standard Wilson lower bound |

## Data checks

Each update also flags things that might be wrong without stopping the update, such as a winner that doesn't match any team, or two names that look like the same person (`Splash` / `Spl4sh`). They appear on the site at `#/checks` and in the Actions run summary.

If two look-alike names really are different people, list them in `data/not-duplicates.csv` and the warning goes away:

```csv
name_a,name_b
Plunder,blunder
```

A tier row for a player who isn't in that tournament's results file is also flagged. If the row is right, add the tournament and player to `data/tier-only-players.csv`:

```csv
tournament,player
MWP-I,Shiba
```

## Setting up GitHub Pages (once)

1. Push this folder to a new GitHub repository.
2. In the repository, go to **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Push any change (or run the workflow from the **Actions** tab). The site appears at `https://<user>.github.io/<repo>/`.

Pull requests run the same checks without publishing, so another editor can propose changes and you can see they're valid before merging.

## Running it locally

You need Node 18 or newer and nothing else.

```sh
node scripts/build.mjs                              # check data and build into dist/
python3 -m http.server 8000 --directory dist        # then open http://localhost:8000
```

## How it's put together

- `data/`: the only thing editors touch.
- `scripts/build.mjs`: reads the CSVs, checks them, computes every leaderboard, and writes `dist/data.json`. It also adds a version tag to each file the page loads, so visitors get updates without a hard refresh. No dependencies.
- `site/`: the static front end (`index.html`, `app.js`, `style.css`). It reads `data.json` and draws the pages in the browser.
- `.github/workflows/`: runs the build on every push and publishes `dist/` to GitHub Pages.

The home page always features the last tournament listed in `tournaments.csv`, in its series colour, and rank movement (▲3 / ▼5) compares each table with the same table before that tournament. Visitors can switch between dark and light mode; the site starts from their device's setting and remembers their choice.

The site uses the Big Shoulders Display and Barlow typefaces, bundled in `site/fonts/` under the SIL Open Font License.

