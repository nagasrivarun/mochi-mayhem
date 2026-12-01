# 🍡 Mochi Mayhem — Online Multiplayer v3.5

A browser-based real-time party strategy game for **2–4 players**. Players can join the same room from different cities, Wi-Fi networks or mobile-data connections using a short room code. No account or installation is required for players.

## What is included

- Create a friends room with a unique 6-character code and share it with up to three friends
- Join from phones, tablets and computers over the public internet
- One Node.js + Express + Socket.IO service serves the website and real-time game server
- Host-controlled start, early event finish, room close and rematch
- Solo mode: play a complete six-round match against one built-in bot when friends are unavailable
- Bot opponent automatically drafts ingredients with a recipe-aware strategy and uses a defensive ability
- Six-round match, ingredient drafting, private secret recipes, character abilities, festival events and scoring
- In-game Recipe Book showing all six recipes, ingredient requirements, live basket progress and secret-recipe bonus
- First-match interactive tutorial, with a replayable How to Play button during the game
- Server-authoritative validation of room membership, phase, ingredient selection and host actions
- Private inventory/secret recipe delivery; other players do not receive your basket
- Reconnection using a browser-stored room/player token while the room remains alive
- Responsive interface, loading states, error messages and connection feedback
- Health endpoint at `/health`

## Run locally

Requirements: Node.js 22 or 24 (both supported).

```bash
npm install
npm run check
npm test
npm start
```

Open http://localhost:3000.

Localhost is only reachable on the same computer. For another device on the same Wi-Fi, use the laptop's LAN IP address. For friends on different networks, deploy the service publicly using the instructions below.

## Automated tests

Run `npm test` to execute the built-in multiplayer server-flow test harness. It checks room creation/joining, code validation, private player state, ingredient drafting, reveal, character ability, host permissions, six-round completion, ranking, rematch and room closure. This harness uses mocked Socket.IO transport and does not replace browser/device testing.

## Deploy online with Render

This repository includes `render.yaml` (Render Blueprint).

1. Create a GitHub repository and upload the contents of this project folder. Keep `render.yaml` at the repository root.
2. Sign in to Render and choose **New → Blueprint**.
3. Connect the GitHub repository containing `render.yaml`.
4. Review the service named `mochi-mayhem` and deploy it.
5. Wait until Render reports the service as **Live**. Open the service's `/health` URL and confirm it returns JSON with `ok: true`.
6. Open the HTTPS URL Render gives you, for example `https://mochi-mayhem.onrender.com`.
7. Create a room and share the 6-character room code and that URL with friends. Friends can use any internet connection.

The app and Socket.IO backend must be deployed together as this single Node service. The Node process binds to `0.0.0.0` and uses the `PORT` value supplied by Render. Do **not** deploy this Socket.IO server as a Vercel serverless function. A static frontend on Vercel by itself cannot host this in-memory Socket.IO game server.

### Free hosting notes

- A free instance may sleep when idle. The first visit after sleeping can take some time to wake it.
- Game rooms are stored in server memory. A server restart, redeploy, sleep cycle or instance replacement can clear active rooms.
- Keep this as one service/one instance. Do not scale to multiple instances until a shared adapter and persistent room store are added.
- Public internet deployment means anyone with the URL can attempt to connect. Share room codes only with people you want in your match.

## How to play

1. One player opens the public game URL and creates a room.
2. Share the URL and six-character room code.
3. Other players open the same URL and enter the code with a unique nickname.
4. The host starts when at least two players are connected (maximum four).
5. In each of six rounds, players select one available ingredient from the shared market.
6. Choices are revealed; a festival event is drawn.
7. Players may activate their one-time character ability.
8. The server applies events, checks the basket against the Recipe Book and automatically crafts at most one complete recipe per player per round. Ingredients used by a crafted recipe are removed; incomplete ingredients stay in the basket.
9. The server calculates scores. Collecting ingredients by itself does not award points; completing a recipe does. A secret-recipe match adds 4 bonus points.
10. Highest score after round six wins. The host can start a rematch from the results screen.

## Game and operational limits

This is a complete playable online multiplayer prototype, not a commercial-scale production service. Current room state is in memory and there is no persistent account system, database, matchmaking, voice chat, anti-cheat telemetry or cross-server room adapter. Reconnect works while the same server process and room remain available. For a public production launch, add a Redis Socket.IO adapter, persistent room/session storage, stronger abuse controls, automated browser tests and monitoring.

## Project structure

```text
mochi-mayhem/
├── public/
│   ├── index.html
│   ├── app.js
│   └── styles.css
├── docs/
│   ├── GAME_DESIGN.md
│   └── ARCHITECTURE.md
├── server.js
├── package.json
├── render.yaml
└── README.md
```

## Solo versus bot

Choose **Play solo vs Mochi Bot** on the setup screen. The server creates a private two-player match containing you and one bot. The bot selects an available market ingredient each round, prioritizing ingredients that help complete recipes, and uses its one-time defensive shield ability. The match uses the same six-round scoring and results flow as a friends match.
