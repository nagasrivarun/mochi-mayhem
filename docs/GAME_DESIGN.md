# Game Design — Mochi Mayhem

## Match
2–4 players, six rounds, approximately 5–8 minutes.

## Round flow
1. Selection: players choose one unique ingredient from the six-item market (30 seconds).
2. Reveal: server reveals all selections and adds ingredients to baskets (capacity five).
3. Event: a festival event is drawn; players can use a one-time character power (20 seconds).
4. Scoring: server applies event effects, crafts the first available recipe, awards points and advances the round.
5. End: after round six, rank players by score; host can start a rematch.

## Characters
- Berry: adds an unclaimed fruit from the current market, if one remains.
- Choco: grants a protective shield.
- Mango: rerolls the festival event.
- Bloo: exchanges one held ingredient for an unclaimed ingredient from the current market.
- Cookie: adds two points to a craft this round.
- Honey: grants a protective shield.

## Recipes
Berry Mochi (8), Choco Cookie (9), Tropical Dream (14), Blueberry Cloud (10), Honey Mochi (9), Choco Mango (11). Completing a secret recipe adds 4 bonus points.

## Events
Sugar Rush (+3 to first craft), Berry Rain (+2 to fruit recipes), Sticky Trouble (blocks selected swap/reroll abilities), Golden Hour (+2 per craft), Sweet Shield (protects all players), Chef's Surprise (bonus ingredient after craft), Kitchen Spill (unshielded player loses one random ingredient).

## Authority
All scoring and actions are validated by the server. Clients display state but do not decide scores.

## Solo opponent

Solo mode creates one human player and one server-controlled Mochi Bot. The bot makes a recipe-aware ingredient pick each round and automatically uses its one-time defensive shield. The bot is scored by the same recipe and event rules as human players.

## First-time player guidance

The first time a player starts a match in a browser, an interactive tutorial explains market selection, the Recipe Book, automatic crafting, secret-recipe bonus, character powers, festival events and the six-round win condition. Players can reopen it with the in-game How to play button. The guide explicitly explains that collecting ingredients alone does not score points.

## Recipe Book UI

The in-game Recipe Book displays all six recipes, each recipe's required ingredients, point value, live progress from the player's private basket, ready-to-craft status and the player's secret-recipe marker. Progress is calculated client-side from the private inventory sent to that player. Crafting remains server-authoritative and happens automatically during round scoring; one recipe is crafted per player per round.
