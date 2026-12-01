# Crown Garden

A small family puzzle. Place crowns so each row, each column, and each colored bed holds exactly one, and no two crowns touch, even at a corner.

Open [index.html](index.html) in a browser, or play the published page. There are no ads, accounts, or tracking.

## How to play

- Tap a square to cycle it: empty, then an ×, then a crown. The × is only your note.
- One crown in each row, each column, and each colored bed.
- Crowns cannot touch, even at a corner. Conflicts are outlined.
- A crown that matches the garden glows green and shows a tick. A wrong crown is marked in red. Empty squares stay unmarked.
- Choose a size (5, 6, 7, or 8) and a level (Easy, Medium, Hard). The level is how long the chain of deductions is, not the size of the board. Every garden has one solution and a clear first step, so it can be finished without guessing.
- Beds stay in a similar size range. None is allowed to cover more than about two fifths of the board. Easy may still include one single-cell bed, which is the obvious first crown.
- Undo, Reset, and New puzzle are under the board. When the garden is settled, Next sits under the grid and loads another puzzle immediately. The solved crowns stay visible.
- The browser keeps a stock of four ready gardens for each size and level. That stock survives reloads and works offline. A background worker refills it, so building a garden does not freeze the board. If the browser cannot use a worker or IndexedDB, the game falls back to a smaller queue stored with the page.

## Install and play offline

After the first visit, Crown Garden can load with no network. A service worker caches the page, manifest, and icons for the `/puzzle-game/` path. New puzzles still come from the saved stock, and the page can build more on the phone itself.

Add it to a phone's home screen from the browser menu (Install app, or Add to Home Screen). The icon is an original crown on warm paper.

Updates: the shell cache is named `crown-garden-shell-v2` in `sw.js`. Bump that name when the page, manifest, or icons change. The visit that finds the new service worker installs the new cache and lets it take over without reloading the game in progress. The next load uses the new shell. If that next load is online, the page is also fetched fresh and saved. If it is offline, the new cache is served.

Family-only. The play logic lives in one page.
