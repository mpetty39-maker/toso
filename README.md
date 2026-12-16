# Toso online

Two players, two devices, one game. One player creates a game and sends the link (or 4-letter code); the other joins and the game starts.

The server holds the real game and checks every move. Each player sees only their own hand; the opponent's hand and the deck show as face-down cards until the game ends.

## Files

```
server.js          Node server: rooms, move checking, hidden information, reconnects
package.json       One dependency: ws (WebSockets)
public/index.html  Page layout and styles
public/client.js   Draws the game and sends your clicks to the server
public/engine.js   Toso rules (the same engine as the test app), used by both server and browser
```

## Try it on your computer first

1. Install Node.js 18 or newer.
2. In this folder, run `npm install`, then `npm start`.
3. Open http://localhost:3000 in two browser windows (use a private window for the second one, so they act as two different devices).

## Put it online (GitHub + Render)

1. Create a new GitHub repository (for example `toso-online`) and upload everything in this folder **except** `node_modules`.
2. On render.com: **New → Web Service**, connect the repository.
3. Settings:
   - Runtime: **Node**
   - Build command: `npm install`
   - Start command: `npm start`
   - Instance type: Free is fine for testing
   - Health check path (optional): `/healthz`
4. Deploy. Render gives you an address like `https://toso-online.onrender.com`. Share that.

Every push to GitHub redeploys automatically.

## How playing works

- **Create game**: enter your name, choose who goes first (Random, Me, My opponent), press Create game. Send the link or code.
- **Join**: open the link (or enter the code), type a name, press Join.
- **Rejoining**: if a page is refreshed or a connection drops, reopening the same link on the same device puts you back in your seat. The other player sees a notice while you're disconnected.
- **Rematch**: after a game, both players press Play again. The loser of the last game goes first.
- The browser tab title shows **● Your move** when it's your turn, so you can keep the game in a background tab.

## Things to know

- **Free Render services sleep** after about 15 minutes without visitors. The first visit after that takes 30 to 60 seconds to wake up.
- **Games live in the server's memory.** A redeploy or restart (including Render's sleep) ends any games in progress. Unused games are cleared after 24 hours.
- Rejoining uses a key saved in the browser, so it works on the same device and browser, not from a different one.

## Rules as built

Same as the test app: 37 cards (25 color+shape, 5 extras with 2 dots on top, 5 extras with 1 dot on every edge, 2 wilds); turn = draw, then draw-or-play (draw only with fewer than 6 cards), then play; House majority takes dominance (ties stay put); a wild in a House copies a card already there; game ends at 7 dominance, a full Village, or an empty deck/face-up row, with the second player always getting the last turn.
