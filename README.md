# Receipts

**Try it: https://ameer-sys.github.io/receipts/**

Your Instagram year, itemized. Drop in the data export Instagram gives you and get a 3D story, a dashboard and a printed receipt to share.

Tap any tile or bar to see what is behind it. The receipt carries your name and its own number.

Everything runs in the browser. The ZIP is read on your device, only the needed JSON files are opened, messages are never opened, and a Content Security Policy stops the page from loading from or sending to any outside address except the visit counter. Links to Instagram still open if you tap them.

Visits are counted anonymously with [GoatCounter](https://www.goatcounter.com), without cookies. `js/count.js` can only send one of three fixed words (`visit`, `sample-opened`, `export-opened`), plus the referring site for a visit. Nothing from the export is included, and copies hosted elsewhere don't count.

## Run it

```
python3 -m http.server 8000
```

Open http://localhost:8000. There is no build step, so Vercel and GitHub Pages can serve the folder as it is.

## Test it

```
python3 test/make_fixture.py /tmp/fixture.zip
node --test test/*.test.mjs
```

## How it fits together

| File | Job |
| --- | --- |
| `js/zip.js` | Reads single files out of a ZIP of any size without loading the rest |
| `js/parse.js` | Turns both of Instagram's JSON layouts into one list of events |
| `js/stats.js` | Every count, the customer types and the roasts |
| `js/stage.js` | The 3D printer and the 365 day tiles (three.js) |
| `js/receipt.js` | Draws the receipt for the printer and the share image |
| `js/music.js` | Plays the soundtrack and a sound for each object |
| `js/sounds.js` | The recordings, packed as text (all CC0) |
| `js/count.js` | Counts visits anonymously |
| `js/app.js` | Screens, story and dashboard |

Not affiliated with Instagram or Meta. three.js is MIT licensed; the fonts (Dela Gothic One, Familjen Grotesk, DotGothic16) use the SIL Open Font License.

Sounds are CC0: instruments from Versilian's VCSL and VSCO 2 Community Edition; object sounds from Kenney, OpenGameArt and SFX Kit by Wyzowl.
