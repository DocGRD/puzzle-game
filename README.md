# Crown Garden

A small family puzzle. Place crowns so each row, each column, and each colored bed holds exactly one, and no two crowns touch, even at a corner.

Open [index.html](index.html) in a browser, or play the published page. It is one file, with no ads, accounts, or tracking.

## How to play

- Tap a square to cycle it: empty, then an ×, then a crown. The × is only your note.
- One crown in each row, each column, and each colored bed.
- Crowns cannot touch, even at a corner. Conflicts are outlined.
- A crown that matches the garden glows green and shows a tick. A wrong crown is marked in red. Empty squares stay unmarked.
- Choose a size (5, 6, 7, or 8) and a level (Easy, Medium, Hard). The level is how long the chain of deductions is, not the size of the board. Every garden has one solution and a clear first step, so it can be finished without guessing.
- Undo, Reset, and New puzzle are under the board. When the garden is settled, Next sits under the grid and loads another puzzle immediately. The solved crowns stay visible.
- The browser keeps a stock of four ready gardens for each size and level. That stock survives reloads and works offline. A background worker refills it, so building a garden does not freeze the board. If the browser cannot use a worker or IndexedDB, the game falls back to a smaller queue stored with the page.

Family-only. The whole game is one file.
