const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");

const timers = [];
let timerId = 0;
const originalSetTimeout = global.setTimeout;
const originalClearTimeout = global.clearTimeout;
const originalLoad = Module._load;
global.setTimeout = (fn, ms) => {
  const timer = { id: ++timerId, fn, ms, cleared: false };
  timers.push(timer);
  return timer;
};
global.clearTimeout = timer => { if (timer) timer.cleared = true; };

const fakeApp = Object.assign(() => {}, {
  use() {}, get() {}
});
function express() { return fakeApp; }
express.static = () => () => {};
const fakeHttp = { createServer: () => ({ listen() {} }) };

class FakeSocket {
  constructor(id, io) {
    this.id = id; this.io = io; this.handlers = {}; this.outbound = [];
    this.data = {}; this.connected = true;
  }
  on(name, fn) { this.handlers[name] = fn; }
  use(fn) { this.middleware = fn; }
  join(room) {
    if (!this.io.rooms.has(room)) this.io.rooms.set(room, new Set());
    this.io.rooms.get(room).add(this);
  }
  leave(room) { this.io.rooms.get(room)?.delete(this); }
  emit(name, payload) { this.outbound.push({ name, payload }); }
  clientEmit(name, payload = {}) {
    return new Promise(resolve => {
      const fn = this.handlers[name];
      assert.ok(fn, `Missing server handler: ${name}`);
      fn(payload, resolve);
    });
  }
  last(name) { return [...this.outbound].reverse().find(x => x.name === name)?.payload; }
}
class FakeIO {
  constructor() { this.handlers = {}; this.rooms = new Map(); this.sockets = new Map(); }
  on(name, fn) { this.handlers[name] = fn; }
  to(target) {
    return { emit: (name, payload) => {
      const socket = this.sockets.get(target);
      if (socket) return socket.emit(name, payload);
      for (const member of this.rooms.get(target) || []) member.emit(name, payload);
    }};
  }
  connect(id) {
    const socket = new FakeSocket(id, this);
    this.sockets.set(id, socket);
    this.handlers.connection(socket);
    return socket;
  }
}
let io;
class Server {
  constructor() { io = new FakeIO(); return io; }
}
Module._load = function(request, parent, isMain) {
  if (request === "express") return express;
  if (request === "http") return fakeHttp;
  if (request === "socket.io") return { Server };
  return originalLoad.call(this, request, parent, isMain);
};

function runTimer(ms) {
  const task = timers.find(t => !t.cleared && t.ms === ms);
  assert.ok(task, `Expected pending ${ms}ms timer`);
  task.cleared = true;
  task.fn();
}

(async () => {
  require(path.join(__dirname, "..", "server.js"));
  const host = io.connect("host-socket");
  const guest = io.connect("guest-socket");

  const created = await host.clientEmit("room:create", { name: "Host", character: "choco" });
  assert.equal(created.ok, true);
  assert.match(created.code, /^[A-F0-9]{6}$/);
  const joined = await guest.clientEmit("room:join", { name: "Guest", character: "cookie", code: created.code });
  assert.equal(joined.ok, true);

  const invalidJoin = await io.connect("third-socket").clientEmit("room:join", {
    name: "Intruder", character: "berry", code: "NOT-A-CODE"
  });
  assert.equal(invalidJoin.ok, false);

  const start = await host.clientEmit("game:start");
  assert.equal(start.ok, true);
  assert.ok(host.last("game:private")?.secretRecipe, "host gets private secret recipe");
  assert.ok(guest.last("game:private")?.secretRecipe, "guest gets private secret recipe");

  const publicState = host.last("room:state");
  assert.equal(publicState.status, "playing");
  assert.equal(publicState.phase, "selection");
  assert.equal(Object.hasOwn(publicState.players[0], "ingredients"), false, "private inventory is not in public room state");
  assert.equal(Object.hasOwn(publicState.players[0], "sessionToken"), false, "reconnect credentials are not public");
  assert.equal(Object.hasOwn(publicState.players[0], "secretRecipeId"), false, "secret recipes are not public");

  const [a, b] = publicState.market;
  assert.equal((await host.clientEmit("game:select", { ingredientId: a.id })).ok, true);
  assert.ok(guest.last("room:state").takenIngredients.includes(a.id), "other players see the ingredient become taken");
  assert.equal((await guest.clientEmit("game:select", { ingredientId: b.id })).ok, true);
  assert.ok(host.last("game:reveal"), "choices are revealed after all players select");

  runTimer(1800);
  assert.equal(host.last("room:state").phase, "event");
  const ability = await host.clientEmit("game:action", { action: "ability" });
  assert.equal(ability.ok, true);
  assert.equal(host.last("game:private").abilityUsed, true);

  const nonHostFinish = await guest.clientEmit("game:finish-turn");
  assert.equal(nonHostFinish.ok, false, "non-host cannot end event phase");
  const finish = await host.clientEmit("game:finish-turn");
  assert.equal(finish.ok, true);
  assert.ok(host.last("game:round-results"), "round results are emitted");
  runTimer(4500);
  assert.equal(host.last("room:state").round, 2);
  assert.equal(host.last("room:state").phase, "selection");

  const closed = await guest.clientEmit("room:close");
  assert.equal(closed.ok, false, "non-host cannot close room");
  const close = await host.clientEmit("room:close");
  assert.equal(close.ok, true);
  assert.ok(guest.outbound.some(x => x.name === "room:closed"));

  // Full six-round match and host rematch flow.
  const host2 = io.connect("host-two");
  const guest2 = io.connect("guest-two");
  const room2 = await host2.clientEmit("room:create", { name: "Chef One", character: "cookie" });
  assert.equal(room2.ok, true);
  assert.equal((await guest2.clientEmit("room:join", {
    name: "Chef Two", character: "honey", code: room2.code
  })).ok, true);
  assert.equal((await guest2.clientEmit("game:start")).ok, false, "non-host cannot start");
  assert.equal((await host2.clientEmit("game:start")).ok, true);

  for (let round = 1; round <= 6; round++) {
    const state = host2.last("room:state");
    assert.equal(state.round, round);
    const [pick1, pick2] = state.market;
    assert.equal((await host2.clientEmit("game:select", { ingredientId: pick1.id })).ok, true);
    assert.equal((await guest2.clientEmit("game:select", { ingredientId: pick2.id })).ok, true);
    runTimer(1800);
    assert.equal(host2.last("room:state").phase, "event");
    assert.equal((await host2.clientEmit("game:finish-turn")).ok, true);
    assert.ok(host2.last("game:round-results"));
    runTimer(4500);
  }
  assert.equal(host2.last("room:state").status, "finished");
  assert.ok(host2.last("game:finished")?.ranking?.length === 2, "final ranking contains both players");
  assert.equal((await host2.clientEmit("game:start")).ok, true, "host can start a rematch");
  assert.equal(host2.last("room:state").round, 1);
  assert.equal(host2.last("room:state").phase, "selection");

  // Solo-vs-bot mode: bot joins automatically, picks each round and can be beaten.
  const solo = io.connect("solo-human");
  const soloRoom = await solo.clientEmit("room:create", { name: "Solo Chef", character: "berry", mode: "bot" });
  assert.equal(soloRoom.ok, true);
  let soloState = solo.last("room:state");
  assert.equal(soloState.players.length, 2);
  assert.equal(soloState.players.filter(x=>x.isBot).length, 1);
  assert.equal(soloState.players.find(x=>x.isBot).name, "Mochi Bot");
  assert.equal((await solo.clientEmit("game:start")).ok, true);
  for(let round=1; round<=6; round++) {
    soloState=solo.last("room:state");
    assert.equal(soloState.round,round);
    const humanPick=soloState.market.find(item=>!soloState.takenIngredients.includes(item.id));
    assert.equal((await solo.clientEmit("game:select",{ingredientId:humanPick.id})).ok,true);
    runTimer(1300);
    assert.equal(solo.last("room:state").phase,"reveal","bot should make its own ingredient pick");
    runTimer(1800);
    assert.equal(solo.last("room:state").phase,"event");
    assert.equal((await solo.clientEmit("game:finish-turn")).ok,true);
    runTimer(4500);
  }
  assert.equal(solo.last("room:state").status,"finished");
  assert.equal(solo.last("game:finished").ranking.length,2);
  assert.ok(solo.last("game:finished").ranking.some(x=>x.isBot),"final ranking includes the bot");

  // Enforce the four-player cap, unique names and reconnect/host handoff.
  const host3 = io.connect("host-three");
  const room3 = await host3.clientEmit("room:create", { name: "Leader", character: "berry" });
  const seats = [];
  for (let i = 1; i <= 3; i++) {
    const seat = io.connect(`seat-${i}`);
    seats.push(seat);
    const result = await seat.clientEmit("room:join", {
      name: `Player ${i}`, character: "honey", code: room3.code
    });
    assert.equal(result.ok, true);
  }
  const duplicate = await io.connect("duplicate-seat").clientEmit("room:join", {
    name: "Player 1", character: "berry", code: room3.code
  });
  assert.equal(duplicate.ok, false, "duplicate nicknames are rejected");
  const fifth = await io.connect("fifth-seat").clientEmit("room:join", {
    name: "Player Five", character: "berry", code: room3.code
  });
  assert.equal(fifth.ok, false, "fifth player is rejected");

  host3.handlers.disconnect();
  const afterDisconnect = seats[0].last("room:state");
  assert.equal(afterDisconnect.hostId, afterDisconnect.players[1].id, "host is handed to a connected player");
  const reconnected = io.connect("host-three-reconnected");
  const invalidRejoin = await io.connect("impersonator").clientEmit("room:rejoin", {
    code: room3.code, sessionToken: room3.playerId
  });
  assert.equal(invalidRejoin.ok, false, "public player IDs cannot be used as reconnect credentials");
  const rejoinResult = await reconnected.clientEmit("room:rejoin", {
    code: room3.code, sessionToken: room3.sessionToken
  });
  assert.equal(rejoinResult.ok, true);
  assert.equal(reconnected.last("room:state").players.find(p => p.id === room3.playerId).connected, true);
  assert.equal((await seats[0].clientEmit("room:close")).ok, true);
  // Closing a room must release every socket for another room.
  const newRoomAfterClose = await seats[0].clientEmit("room:create", {
    name: "Fresh Host", character: "berry"
  });
  assert.equal(newRoomAfterClose.ok, true, "players can create a new room after the previous room closes");

  const html = fs.readFileSync(path.join(__dirname, "..", "public", "index.html"), "utf8");
  const client = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");
  const styles = fs.readFileSync(path.join(__dirname, "..", "public", "styles.css"), "utf8");
  assert.match(html, /id="recipeBook"/, "Recipe Book UI exists");
  assert.match(html, /id="tutorialOverlay"/, "first-time tutorial exists");
  assert.match(client, /function renderRecipeBook/, "recipe progress renderer exists");
  assert.match(client, /showTutorial\(\)/, "tutorial is shown on first game start");
  assert.match(client, /mochiTutorialSeen/, "tutorial completion is remembered");
  assert.match(styles, /\.recipe-book-grid/, "Recipe Book styles exist");
  console.log("PASS: create/join, 4-player cap, solo-vs-bot six-round match, bot picks, duplicate-name rejection, private state, drafting, reveal, abilities, host permissions/handoff, reconnect, ranking, rematch, room closure, Recipe Book UI and first-time tutorial");
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => {
  global.setTimeout = originalSetTimeout;
  global.clearTimeout = originalClearTimeout;
  Module._load = originalLoad;
});
