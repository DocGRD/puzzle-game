# Crown Garden

A family puzzle. Place one crown in each row, each column, and each colored bed. Crowns cannot touch, even at a corner.

Open [index.html](index.html) in a browser, or play the published page. There are no ads, accounts, or tracking. Pictures you add stay on the device.

## How to play

- Choose **Notes** or **Crown**. In Notes, a tap sets or clears an ×. Notes are free. The × is a thick dark mark with a white outline so it stays visible on patterns and on the picture. In Crown, a tap sets or clears a crown.
- One crown in each row, each column, and each bed. A bed is a color, and on a hard garden it may be split into separate pieces that still share one crown.
- Every garden starts with 3 hearts. A wrong crown costs a heart. After three wrong crowns the garden starts over. A correct crown earns 1 point and opens that whole bed.
- Each bed has its own color and its own pattern. The default colors are the Okabe–Ito color-blind-safe set. Under Settings you can switch to high contrast, soft garden, a second red-green-safe set, or night. The choice stays on the device. Patterns stay off, including in color-blind safe mode, unless you turn them on. When they are on, the marks are soft.
- Choose a size (5, 6, 7, or 8) and a level (Easy, Medium, Hard). The level is the hardest solving step the garden needs. Every garden has one solution and can be finished from the steps in the Logic guide, without guessing.
- **Daily** grows today's garden from the date in America/New_York. The same date gives the same board on a second visit or another phone. Each garden also has a short seed. Copy it, share it, or type a seed to open that board. The phone still checks that the board has one solution. Pictures stay with each phone's own setting. Boards stay 8×8 or smaller.
- Easy and Medium beds are each one connected area. Only Easy may include a single-cell bed. No bed covers more than 30% of the board, and the beds stay in a similar size range. Hard may split one bed into separate pieces that share a color and a pattern.
- **Hint** explains the next step in three presses: where to look, why, then the move. Each garden includes 2 free hints. Another hint costs 1 point. A hint never costs a heart, and a wrong crown does not offer one. The hint links to that step in the Logic guide. Close hides the hint and its board marks.
- **Feedback**, in the header, in Settings, after a restart, and on the settled screen, opens a form in a new tab. The garden's size, level, seed, palette, and progress are filled in. The note itself is left blank. Nothing is sent until the form is submitted, and no email is asked for.
- When a garden is settled, the markings leave, including the bed patterns. Fireworks is the default: a fuse lights on the finishing crown and burns outward, splitting at each join, then each × pops and each crown goes off. Simple fade is the quieter choice, under Settings, and it is used when the phone asks for less motion. Tap the picture to skip. Show puzzle brings the marks back. The choice stays on the device. With no picture, the plain colored beds remain. The settled bar is the only finish message.
- Settings are grouped into Pictures, Appearance, Play aids, Finish animation, and Help and feedback. Saved choices stay as they were. Under Play aids, Highlight ruled-out squares is off unless you turn it on. When it is on, a placed crown lightly marks the squares it rules out: the same row, column, and bed, and every touching square. The marks update when a crown is placed, removed, or undone.
- Undo, Reset, and New puzzle are under the board. When the garden is settled, Next loads another puzzle. The solved crowns stay visible.
- Under Settings, add one photo or a batch from the device. Nothing is uploaded. Choose no picture, one pinned picture, a random picture from yours, a random curated picture, or a random picture from all available pictures. The last choice is the default for a new player. It mixes the curated set with the phone's own photos, and uses whichever of those two sets is present if the other is empty. Existing players keep the picture choice they already saved. Curated pictures are the ones approved in `curated.json`. Each picture in the chosen set is shown before any repeats. An IndexedDB cache keeps those pictures and their credits so later gardens are instant and still work offline. If that cache is empty and there is no network, the garden falls back to your own pictures, or to the plain board. The picture sits behind the board. A correct crown reveals that bed's part of it, and a split bed reveals every piece at once. Crowns, × notes, the cell lines, and the thick bed borders stay on top. When a curated garden is settled, the credit names the title, author, and license, with a link to the Commons page.
- The browser keeps a stock of ready gardens for each size and level. That stock survives reloads and works offline. A background worker refills it. If the browser cannot use a worker or IndexedDB, the game falls back to a smaller queue stored with the page.

## Install and play offline

After the first visit, Crown Garden can load with no network. A service worker caches the page, the puzzle engine, the picture helper, the curated list, the manifest, and the icons. New puzzles still come from the saved stock, and the page can build more on the device itself. Cached curated pictures stay in IndexedDB, separate from that shell cache.

Add it to a phone's home screen from the browser menu (Install app, or Add to Home Screen). The icon is an original crown on warm paper.

Updates: the shell cache is named `crown-garden-shell-v14` in `sw.js`. Bump that name when the page, `engine.js`, `commons.js`, `settings.js`, `daily.js`, `curate.js`, `curated.json`, the manifest, or the icons change. Script and page files are fetched from the network first so a phone does not keep an old helper after an update.

## Curate pictures

The owner page is [curate.html](curate.html). The play page does not link to it. Open that address on a phone, swipe right or tap Keep, swipe left or tap Discard, then use Review to remove a kept picture or Add more to keep swiping. Discarded pictures stay hidden.

Saving: each Keep or Discard is stored on the phone, and the game on that same phone can use the latest save right away. That copy disappears if the browser data is cleared. Tap Save and download `curated.json`, then put that file in the repo in place of the old one. After the site updates, every player uses that list, and opening the curate page again restores it even if the phone was cleared. Import a saved file if you need to recover a list that was not committed yet.

## Tests

The solver and generator checks live in [test/rules.test.js](test/rules.test.js). Commons selection, parsing, caching, and fallback checks live in [test/commons.test.js](test/commons.test.js). Daily seeds live in [test/daily.test.js](test/daily.test.js). Settings migration lives in [test/settings.test.js](test/settings.test.js). From the repo root:

```
node test/rules.test.js
node test/commons.test.js
node test/daily.test.js
node test/settings.test.js
```

They cover the no-guess guarantee, a unique solution, the size and contiguity rules for Easy, Medium, and Hard, that every bed palette has eight clearly distinct colors, that the feedback link fills in the garden without writing the player's note, that the finish animation ends with the lines and marks gone, that the fireworks fuse starts at the finishing crown and branches, that the play page can close a hint, keep one settled message, hide bed patterns when a garden settles, and keep patterns and ruled-out highlights off until they are turned on, that curated pictures keep attribution, hide discarded candidates, show every picture before repeating, trim the cache, and fall back offline, that all-available pictures mix the curated set with device photos and do not repeat until that combined pool has been shown, that a Daily date and a typed seed rebuild the same unique board, and that older saved settings keep their values on the grouped page.

Family-only. The play logic lives in `engine.js` and `index.html`. Daily and seeds live in `daily.js`. Settings live in `settings.js`.
