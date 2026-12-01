# Architecture — Online Multiplayer v3.5

- **Browser client:** HTML/CSS/JavaScript; responsive on desktop and mobile.
- **HTTP server:** Express serves the static game and `/health`.
- **Realtime transport:** Socket.IO over WebSocket with polling fallback, same origin.
- **Authoritative state:** Node.js server owns rooms, player identity, selections, inventory, rounds, event resolution and scores.
- **Room identity:** random six-character uppercase hexadecimal code; high-entropy private reconnect token is stored in browser local storage; it is never included in public room snapshots.
- **Private state:** secret recipe and inventory are sent only to the player's socket. Public room snapshots contain public player data and scores only.
- **Deployment:** single Render Web Service; same public HTTPS origin serves the frontend and Socket.IO endpoint. The process binds to `0.0.0.0` and reads the hosting provider's `PORT`.

## Important deployment constraint

The in-memory `Map` of rooms is process-local. Run one service instance. A restart clears rooms. Horizontal scaling requires a shared state store and Socket.IO adapter (for example Redis) plus persistent player/session records.


## Bot mode

A solo room contains one human host and one server-controlled bot seat. The bot is part of authoritative room state, drafts an available market ingredient on a short server timer using recipe-progress scoring, and uses a defensive shield ability. Bot seats have no socket or reconnect token and are excluded from host handoff.
