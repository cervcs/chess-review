# Chess game review

Type a Chess.com or Lichess username and get your recent games analysed by Stockfish 19, in the browser.

A static site: no server, build step or keys. Serve this folder from any web host.

- `index.html`, `style.css`, `app.js`: the site
- `core.js`: engine workers, move ratings, accuracy, mistake reasons
- `board.js`: the chessboard
- When changing a script or stylesheet, raise its `?v=` number everywhere it is loaded, so browsers fetch the new one
- `engine/`: [Stockfish.js 19](https://github.com/nmrugg/stockfish.js/tree/v19.0.2) lite, single-threaded, GPLv3
- `chess.js`: [chess.js](https://github.com/jhlywa/chess.js) 1.4.0, BSD-2-Clause
- `openings.txt`: from [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings), CC0
- `pieces/`: by Colin M.L. Burnett, GPLv2+

Licensed under GPLv3 (see `LICENSE`).

## The connector (ask your own AI about your games)

`api/mcp.js` is a remote connector (MCP server) for Claude, ChatGPT and other AI apps. It reads a player's public games from Chess.com or Lichess, works out the numbers, and runs Stockfish on request. It has no sign-in, stores nothing and needs no keys.

To host it: import this repository at vercel.com/new and deploy with the settings it suggests. The address to add to your AI app is `https://YOUR-PROJECT.vercel.app/mcp`.

- `server/games.js` fetches games from both sites
- `server/stats.js` counts results by opening, opponent, time of day and so on
- `server/review.js` runs Stockfish with the same move ratings as the website
- `server/tools.js` lists what an AI can ask for
