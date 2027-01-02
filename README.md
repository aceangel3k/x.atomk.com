# x.atomk.com

[x.atomk.com](https://x.atomk.com/) is Angel Espiritu's calendar of creative-coding experiments. Each experiment sits on the day it was made. Pick a day to open the piece, or use the months along the bottom to move through the year.

## Experiments

| Date | Experiment | Description | Folder |
| --- | --- | --- | --- |
| 2027-01-01 | [First Light](https://x.atomk.com/first-light/) | Blue hour fireworks over a glass bay. Tap to launch, hold to charge. | [`first-light/`](first-light/) |
| 2026-12-31 | [Aero Atrium](https://x.atomk.com/aero/) | Smash-style mecha fighter. Lose your mech, eject at lemming scale, race for the spare. | [`aero/`](aero/) |
| 2026-12-30 | [Senna](https://x.atomk.com/senna/) | An original J-pop idol drawn with sprite stacking, dancing a Hare Hare Yukai loop. Drag to turn her around. | [`senna/`](senna/) |
| 2026-12-29 | [Grove](https://x.atomk.com/grove/) | An explorable grove around a pond. Drag to look, and use WASD or the arrows to walk. | [`grove/`](grove/) |
| 2026-12-29 | [Sakura Storm](https://x.atomk.com/sakura/) | A Tokyo rooftop under a storm of petals. Stir the wind, tap the sky for lightning, and watch the moon turn. | [`sakura/`](sakura/) |
| 2026-12-29 | [Wash](https://x.atomk.com/wash/) | Turn a photo into ink on paper. Set how dark and how loose the wash is, then download it. | [`wash/`](wash/) |
| 2026-12-28 | [Ink](https://x.atomk.com/fluid/) | Ink on paper. Stir it with the pointer or a finger. | [`fluid/`](fluid/) |
| 2026-12-28 | [Tetris](https://x.atomk.com/tetris/) | A Three.js Tetris, played in the browser. | [`tetris/`](tetris/) |
| 2026-12-28 | [Groktris](https://x.atomk.com/groktris/) | Neon 3D Tetris with hold, a ghost piece, and touch controls. | [`groktris/`](groktris/) |
| 2026-12-28 | [Snake](https://x.atomk.com/snake/) | A Three.js Snake. Eat the orbs and don't crash. | [`snake/`](snake/) |
| 2026-12-26 | [Cyan Orbital Spaceport](https://www.atomk.com/ds-oribalstation-fpv/index.html) | An orbital spaceport flythrough with an FPV freestyle camera. | Hosted elsewhere, not in this repo |

## Structure

The site is static and needs no build step. Serve the repository root with any local web server, for example `python3 -m http.server 8000`.

- `index.html`, `app.js`, and `styles.css` make up the shared calendar.
- `fonts/` holds the fonts used across the site.
- Each experiment has its own folder with an `index.html` and any scripts, styles, and vendored libraries it uses. Libraries are stored in that experiment's `vendor/` folder.

## Adding an experiment

1. Create a folder for the experiment, named after its slug, with an `index.html` inside.
2. Add an entry to the `EXPERIMENTS` array near the top of `app.js`:

   ```js
   {
     slug: "my-experiment",
     title: "My Experiment",
     url: "https://x.atomk.com/my-experiment/",
     note: "A short description of the experiment.",
     date: "2026-12-31"
   }
   ```

   `date` uses `YYYY-MM-DD`. The calendar places the entry on that day and uses `url` both to embed the experiment and to link to it.
3. Change the cache query on the script tag in `index.html`, for example from `app.js?v=cal7` to `app.js?v=cal8`. If you change the calendar styles, do the same for `styles.css?v=cal1`.
4. When you change an individual experiment, update the `?v=` queries for its changed assets too, including any module imports that reference them.

## Deployment

Commit your changes before deploying, so the live site always matches a commit. Then copy the committed files to the server's web root with `rsync` or `scp`, leaving out `.git/`. Do not upload backups, server configuration, or credentials.

To roll back, revert the commit and deploy again.

## License

Everything in this repository is available under the [MIT License](LICENSE), Copyright (c) 2026 Angel Espiritu, with the following exceptions.

- **Fonts.** Newsreader, Familjen Grotesk, and IBM Plex Mono are licensed under the SIL Open Font License 1.1, not MIT. See [`fonts/OFL-Newsreader.txt`](fonts/OFL-Newsreader.txt), [`fonts/OFL-FamiljenGrotesk.txt`](fonts/OFL-FamiljenGrotesk.txt), and [`fonts/OFL-IBMPlexMono.txt`](fonts/OFL-IBMPlexMono.txt). The same fonts and license files are copied into `grove/fonts/`.
- **Third-party code.** Vendored libraries keep their own licenses, such as Three.js (`THREE-LICENSE.txt` in each experiment's `vendor/` folder) and [ply2d](senna/vendor/ply2d/LICENSE). Other libraries included with Three.js carry their notices in the files themselves or alongside them.
- **Reserved experiments.** If a folder contains its own `LICENSE` or `NOTICE` file saying "All rights reserved", that notice overrides the MIT License for that folder and its contents. Third-party code and fonts inside the folder remain under their original licenses.
