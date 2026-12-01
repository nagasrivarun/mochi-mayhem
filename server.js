const express = require("express");
const http = require("http");
const path = require("path");
const { Server } = require("socket.io");
const crypto = require("crypto");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  // Frontend and Socket.IO are served from this same origin in the Render deployment.
  transports: ["websocket", "polling"],
  pingInterval: 25000,
  pingTimeout: 20000,
  maxHttpBufferSize: 1e5
});
const PORT = process.env.PORT || 3000;
app.use(express.static(path.join(__dirname, "public")));
app.get("/health", (_req, res) => res.status(200).json({
  ok: true, game: "Mochi Mayhem", version: "3.5.0",
  uptime: Math.round(process.uptime()), activeRooms: rooms.size
}));
app.use((_req, res) => res.status(404).send("Page not found — return to the Mochi Mayhem home page."));
app.use((err, _req, res, _next) => {
  console.error("HTTP request error:", err);
  if (res.headersSent) return;
  res.status(500).json({ ok: false, error: "The server could not complete that request." });
});

const rooms = new Map();
const ingredients = [
  { id:"strawberry", name:"Strawberry", emoji:"🍓" },
  { id:"blueberry", name:"Blueberry", emoji:"🫐" },
  { id:"mango", name:"Mango", emoji:"🥭" },
  { id:"cream", name:"Cream", emoji:"🍦" },
  { id:"chocolate", name:"Chocolate", emoji:"🍫" },
  { id:"cookie", name:"Cookie", emoji:"🍪" },
  { id:"mochi", name:"Mochi", emoji:"🍡" },
  { id:"honey", name:"Honey", emoji:"🍯" }
];
const characters = [
  { id:"berry", name:"Berry", emoji:"🍓", ability:"Once per game, take one extra available fruit after the reveal." },
  { id:"choco", name:"Choco", emoji:"🍫", ability:"Once per game, protect one ingredient from a negative event." },
  { id:"mango", name:"Mango", emoji:"🥭", ability:"Once per game, reroll the festival event." },
  { id:"bloo", name:"Bloo", emoji:"🫐", ability:"Once per game, exchange one held ingredient for a random market ingredient." },
  { id:"cookie", name:"Cookie", emoji:"🍪", ability:"Once per game, gain 2 bonus points after crafting." },
  { id:"honey", name:"Honey", emoji:"🍯", ability:"Once per game, protect one ingredient from being lost to a negative event." }
];
const recipes = [
  { id:"berry-mochi", name:"Berry Mochi", needs:["strawberry","mochi"], points:8, emoji:"🍓🍡" },
  { id:"choco-cookie", name:"Choco Cookie", needs:["chocolate","cookie"], points:9, emoji:"🍫🍪" },
  { id:"tropical-dream", name:"Tropical Dream", needs:["mango","honey","cream"], points:14, emoji:"🥭🍯🍦" },
  { id:"blueberry-cloud", name:"Blueberry Cloud", needs:["blueberry","cream"], points:10, emoji:"🫐🍦" },
  { id:"honey-mochi", name:"Honey Mochi", needs:["honey","mochi"], points:9, emoji:"🍯🍡" },
  { id:"choco-mango", name:"Choco Mango", needs:["chocolate","mango"], points:11, emoji:"🍫🥭" }
];
const events = [
  { id:"sugar-rush", name:"Sugar Rush", emoji:"⚡", text:"The first recipe crafted this round earns +3 bonus points.", effect:"firstRecipeBonus" },
  { id:"berry-rain", name:"Berry Rain", emoji:"🍓", text:"Fruit recipes earn +2 bonus points this round.", effect:"fruitBonus" },
  { id:"sticky-trouble", name:"Sticky Trouble", emoji:"🫠", text:"No character swap abilities can be used this round.", effect:"noSwap" },
  { id:"golden-hour", name:"Golden Hour", emoji:"🌟", text:"Every completed recipe earns +2 bonus points.", effect:"allRecipeBonus" },
  { id:"sweet-shield", name:"Sweet Shield", emoji:"🛡️", text:"Everyone receives one protective shield for this round.", effect:"shield" },
  { id:"chef-surprise", name:"Chef's Surprise", emoji:"🎁", text:"Players who craft a recipe draw one extra ingredient after scoring.", effect:"bonusDraw" },
  { id:"kitchen-spill", name:"Kitchen Spill", emoji:"🫗", text:"Without a shield, each chef loses one random ingredient before crafting.", effect:"ingredientSpill" }
];
const pick = arr => arr[Math.floor(Math.random()*arr.length)];
const shuffle = arr => [...arr].sort(() => Math.random() - .5);
const code = () => crypto.randomBytes(3).toString("hex").toUpperCase();
const publicPlayer = p => ({ id:p.id, name:p.name, character:p.character, score:p.score, connected:p.connected, recipesCompleted:p.recipesCompleted, isBot:!!p.isBot });
function safeTokenMatch(expected, supplied) {
  if(typeof expected!=="string" || typeof supplied!=="string" || expected.length!==64 || supplied.length!==64) return false;
  try { return crypto.timingSafeEqual(Buffer.from(expected,"hex"),Buffer.from(supplied,"hex")); }
  catch { return false; }
}
function roomView(room) {
  return {
    code:room.code, status:room.status, hostId:room.hostId,
    players:[...room.players.values()].map(publicPlayer),
    connectedPlayers:[...room.players.values()].filter(p=>p.connected).length,
    round:room.game?.round || 0, totalRounds:6,
    phase:room.game?.phase || "waiting",
    market:room.game?.market || [],
    takenIngredients:room.game?.selections ? Object.values(room.game.selections) : [],
    event:room.game?.event || null,
    deadline:room.game?.deadline || null,
    scores:room.game ? Object.fromEntries([...room.players.values()].map(p=>[p.id,p.score])) : {}
  };
}
function broadcast(room) { io.to(room.code).emit("room:state", roomView(room)); }
function playerBySocket(room, socket) { return [...room.players.values()].find(p=>p.socketId===socket.id); }
function privateState(room, player) {
  const recipe = recipes.find(r=>r.id===player.secretRecipeId);
  player.socketId && io.to(player.socketId).emit("game:private", {
    secretRecipe:recipe, abilityUsed:player.abilityUsed, inventory:player.ingredients
  });
}
function createMarket() { return shuffle(ingredients).slice(0,6); }
function beginRound(room) {
  const g=room.game;
  g.phase="selection"; g.event=null; g.eventResolved=false; g.firstCrafter=false;
  g.selections={}; g.actions={}; g.market=createMarket();
  g.deadline=Date.now()+30000;
  broadcast(room);
  io.to(room.code).emit("game:notice",{type:"round",text:`Round ${g.round} — choose one ingredient!`});
  clearTimeout(g.timer);
  clearTimeout(g.botTimer);
  g.timer=setTimeout(()=>resolveSelections(room),30000);
  const bot=[...room.players.values()].find(p=>p.isBot);
  if(bot) g.botTimer=setTimeout(()=>{
    if(room.status!=="playing" || room.game!==g || g.phase!=="selection" || g.selections[bot.id]) return;
    const taken=Object.values(g.selections);
    const available=g.market.filter(i=>!taken.includes(i.id));
    if(!available.length) return;
    // Prefer ingredients that move the bot closer to a recipe it can complete.
    const chosen=available.map(item=>{
      const held=new Set(bot.ingredients.map(i=>i.id)); held.add(item.id);
      const best=recipes.reduce((score,recipe)=>Math.max(score,recipe.needs.filter(id=>held.has(id)).length/recipe.needs.length),0);
      return {item,score:best+Math.random()*0.08};
    }).sort((a,b)=>b.score-a.score)[0].item;
    g.selections[bot.id]=chosen.id;
    io.to(room.code).emit("game:selection-count",{count:Object.keys(g.selections).length,total:room.players.size});
    broadcast(room);
    if(Object.keys(g.selections).length===room.players.size) resolveSelections(room);
  },1300);
}
function startGame(room) {
  room.status="playing";
  room.game={round:1,phase:"selection",market:createMarket(),event:null,selections:{},actions:{},deadline:null,firstCrafter:false,timer:null};
  for (const p of room.players.values()) {
    p.score=0; p.ingredients=[]; p.recipesCompleted=0; p.abilityUsed=false;
    p.secretRecipeId=pick(recipes).id; p.shield=false;
    privateState(room,p);
  }
  io.to(room.code).emit("game:started");
  beginRound(room);
}
function resolveSelections(room) {
  if (!room || room.status!=="playing" || room.game.phase!=="selection") return;
  clearTimeout(room.game.timer);
  const g=room.game;
  for (const p of room.players.values()) {
    if (!g.selections[p.id]) {
      const available=g.market.filter(i=>!Object.values(g.selections).includes(i.id));
      const chosen=available.length?pick(available):pick(ingredients);
      g.selections[p.id]=chosen.id;
    }
  }
  g.phase="reveal";
  const reveal=[];
  for (const p of room.players.values()) {
    const id=g.selections[p.id];
    const item=ingredients.find(i=>i.id===id);
    if (p.ingredients.length<5) p.ingredients.push(item);
    reveal.push({playerId:p.id,name:p.name,ingredient:item});
  }
  broadcast(room);
  io.to(room.code).emit("game:reveal",{choices:reveal});
  setTimeout(()=>startEventPhase(room),1800);
}
function startEventPhase(room) {
  if(room.status!=="playing") return;
  const g=room.game; g.phase="event"; g.event=pick(events); g.deadline=Date.now()+20000;
  if(g.event.effect==="shield") for(const p of room.players.values()) p.shield=true;
  for(const bot of room.players.values()) {
    if(bot.isBot && !bot.abilityUsed && ["choco","honey"].includes(bot.character)) {
      bot.shield=true; bot.abilityUsed=true;
    }
  }
  broadcast(room);
  io.to(room.code).emit("game:event",g.event);
  clearTimeout(g.timer);
  g.timer=setTimeout(()=>finishRound(room),20000);
}
function craftAvailable(p) {
  return recipes.filter(r=>r.needs.every(id=>p.ingredients.some(i=>i.id===id)));
}
function removeRecipeIngredients(p, recipe) {
  for(const id of recipe.needs) {
    const idx=p.ingredients.findIndex(i=>i.id===id);
    if(idx>=0) p.ingredients.splice(idx,1);
  }
}
function finishRound(room) {
  if(room.status!=="playing") return;
  clearTimeout(room.game.timer);
  clearTimeout(room.game.botTimer);
  const g=room.game; g.phase="scoring";
  const results=[];
  for(const p of room.players.values()) {
    let crafted=[];
    if(g.event?.effect==="ingredientSpill" && !p.shield && p.ingredients.length) {
      const spilledIndex=Math.floor(Math.random()*p.ingredients.length);
      p.ingredients.splice(spilledIndex,1);
    }
    const possible=craftAvailable(p);
    if(possible.length) {
      const recipe=possible[0]; removeRecipeIngredients(p,recipe);
      let points=recipe.points;
      if(g.event?.effect==="allRecipeBonus") points+=2;
      if(g.event?.effect==="fruitBonus" && recipe.needs.some(id=>["strawberry","blueberry","mango"].includes(id))) points+=2;
      if(g.event?.effect==="firstRecipeBonus" && !g.firstCrafter) { points+=3; g.firstCrafter=true; }
      if(p.character==="cookie" && g.actions[p.id]==="ability") { points+=2; }
      p.score+=points; p.recipesCompleted++; crafted=[{name:recipe.name,points,emoji:recipe.emoji}];
      if(recipe.id===p.secretRecipeId) { points+=4; p.score+=4; crafted[0].points+=4; crafted[0].secretBonus=4; }
      if(g.event?.effect==="bonusDraw" && p.ingredients.length<5) p.ingredients.push(pick(ingredients));
    }
    results.push({playerId:p.id,name:p.name,crafted,score:p.score});
    p.shield=false;
    privateState(room,p);
  }
  g.phase="scoring"; g.deadline=null;
  broadcast(room);
  io.to(room.code).emit("game:round-results",{results,round:g.round,event:g.event});
  setTimeout(()=>{
    if(room.status!=="playing" || room.game!==g) return;
    if(room.game.round>=6) {
      room.game.phase="finished"; room.status="finished";
      const ranking=[...room.players.values()].sort((a,b)=>b.score-a.score);
      broadcast(room);
      let currentRank=0;
      room.game.ranking=ranking.map((p,index)=>{
        if(index===0 || p.score<ranking[index-1].score) currentRank=index+1;
        return {...publicPlayer(p),rank:currentRank};
      });
      const topScore=ranking[0]?.score;
      room.game.winner=ranking.filter(p=>p.score===topScore).map(p=>p.name).join(" & ")||null;
      io.to(room.code).emit("game:finished",{ranking:room.game.ranking,winner:room.game.winner});
    } else {
      room.game.round++; beginRound(room);
    }
  },4500);
}
function closeRoom(room) {
  clearTimeout(room.game?.timer);
  clearTimeout(room.game?.botTimer);
  if(room.game) room.game.phase="closed";
  room.status="closed";
  io.to(room.code).emit("room:closed");
  // Detach connected sockets so players can immediately create or join
  // another room without refreshing the browser.
  for(const player of room.players.values()) {
    if(!player.socketId) continue;
    const member=io.sockets?.sockets?.get(player.socketId) || io.sockets?.get?.(player.socketId);
    if(member) {
      member.leave(room.code);
      if(member.data.roomCode===room.code) {
        member.data.roomCode=null;
        member.data.playerId=null;
      }
    }
  }
  rooms.delete(room.code);
}
io.on("connection",socket=>{
  // Small per-socket event budget to prevent accidental or abusive event floods.
  const eventTimes=[];
  socket.use((packet,next)=>{
    const now=Date.now();
    while(eventTimes.length && now-eventTimes[0]>10000) eventTimes.shift();
    if(eventTimes.length>=100) return next(new Error("Too many actions. Please slow down."));
    eventTimes.push(now);
    next();
  });
  socket.on("room:create",(data,ack=()=>{})=>{
    if(socket.data.roomCode) return ack({ok:false,error:"Leave your current room before creating another."});
    const name=String(data?.name||"").replace(/[\u0000-\u001f\u007f]/g,"").trim().slice(0,18);
    const character=characters.some(c=>c.id===data?.character)?data.character:"berry";
    if(name.length<2) return ack({ok:false,error:"Nickname must contain at least 2 characters."});
    let roomCode; do {roomCode=code();} while(rooms.has(roomCode));
    const playerId=crypto.randomUUID();
    const room={code:roomCode,hostId:playerId,status:"waiting",players:new Map(),game:null,mode:data?.mode==="bot"?"bot":"friends"};
    const player={id:playerId,sessionToken:crypto.randomBytes(32).toString("hex"),name,character,score:0,ingredients:[],connected:true,socketId:socket.id,recipesCompleted:0,abilityUsed:false,secretRecipeId:null,isBot:false};
    room.players.set(playerId,player);
    if(room.mode==="bot") {
      const botId=crypto.randomUUID();
      room.players.set(botId,{id:botId,sessionToken:null,name:"Mochi Bot",character:"honey",score:0,ingredients:[],connected:true,socketId:null,recipesCompleted:0,abilityUsed:false,secretRecipeId:null,isBot:true,shield:false});
    }
    rooms.set(roomCode,room);
    socket.join(roomCode); socket.data.roomCode=roomCode; socket.data.playerId=playerId;
    ack({ok:true,code:roomCode,playerId,sessionToken:player.sessionToken}); broadcast(room);
  });
  socket.on("room:join",(data,ack=()=>{})=>{
    if(socket.data.roomCode) return ack({ok:false,error:"Leave your current room before joining another."});
    const roomCode=String(data?.code||"").trim().toUpperCase();
    if(!/^[A-F0-9]{6}$/.test(roomCode)) return ack({ok:false,error:"Room codes must contain 6 hexadecimal characters (A–F and 0–9)."});
    const room=rooms.get(roomCode);
    const name=String(data?.name||"").replace(/[\u0000-\u001f\u007f]/g,"").trim().slice(0,18);
    const character=characters.some(c=>c.id===data?.character)?data.character:"berry";
    if(!room) return ack({ok:false,error:"Room not found. Check the code and try again."});
    if(name.length<2) return ack({ok:false,error:"Nickname must contain at least 2 characters."});
    if(room.status!=="waiting") return ack({ok:false,error:"This match has already started."});
    if(room.players.size>=4) return ack({ok:false,error:"This room is full (4 players maximum)."});
    if([...room.players.values()].some(p=>p.name.toLowerCase()===name.toLowerCase())) return ack({ok:false,error:"That nickname is already taken in this room."});
    const playerId=crypto.randomUUID();
    const player={id:playerId,sessionToken:crypto.randomBytes(32).toString("hex"),name,character,score:0,ingredients:[],connected:true,socketId:socket.id,recipesCompleted:0,abilityUsed:false,secretRecipeId:null,isBot:false};
    room.players.set(playerId,player);
    const currentHost=room.players.get(room.hostId);
    if(!currentHost?.connected) room.hostId=playerId;
    socket.join(room.code); socket.data.roomCode=room.code; socket.data.playerId=playerId;
    ack({ok:true,code:room.code,playerId,sessionToken:player.sessionToken}); broadcast(room);
  });
  socket.on("room:rejoin",(data,ack=()=>{})=>{
    if(socket.data.roomCode) return ack({ok:false,error:"Leave your current room before reconnecting to another."});
    const room=rooms.get(String(data?.code||"").toUpperCase());
    const p=room&&[...room.players.values()].find(player=>safeTokenMatch(player.sessionToken,data?.sessionToken));
    if(!room||!p) return ack({ok:false,error:"Your reconnect session is invalid or has expired."});
    p.connected=true; p.socketId=socket.id;
    if(!room.hostId) room.hostId=p.id;
    socket.join(room.code); socket.data.roomCode=room.code; socket.data.playerId=p.id;
    ack({ok:true,code:room.code,playerId:p.id,sessionToken:p.sessionToken}); broadcast(room);
    if(room.game) privateState(room,p);
    if(room.status==="finished") socket.emit("game:finished",{ranking:room.game.ranking||[],winner:room.game.winner});
  });
  socket.on("game:start",(_data,ack=()=>{})=>{
    const room=rooms.get(socket.data.roomCode); const p=room&&playerBySocket(room,socket);
    if(!room||!p) return ack({ok:false,error:"Room not found."});
    if(p.id!==room.hostId) return ack({ok:false,error:"Only the host can start the game."});
    if(!["waiting","finished"].includes(room.status)||room.players.size<2) return ack({ok:false,error:"At least two connected players are needed."});
    if([...room.players.values()].filter(x=>x.connected).length<2) return ack({ok:false,error:"At least two players must be connected."});
    startGame(room); ack({ok:true});
  });
  socket.on("game:select",(data,ack=()=>{})=>{
    const room=rooms.get(socket.data.roomCode); const p=room&&playerBySocket(room,socket);
    if(!room||!p||room.game?.phase!=="selection") return ack({ok:false,error:"Ingredient selection is closed."});
    if(room.game.selections[p.id]) return ack({ok:false,error:"You already selected this round."});
    const id=String(data?.ingredientId||"");
    if(!room.game.market.some(i=>i.id===id)) return ack({ok:false,error:"That ingredient is not in the market."});
    if(Object.values(room.game.selections).includes(id)) return ack({ok:false,error:"Another player just took that ingredient."});
    room.game.selections[p.id]=id;
    ack({ok:true});
    io.to(room.code).emit("game:selection-count",{count:Object.keys(room.game.selections).length,total:room.players.size});
    broadcast(room);
    if(Object.keys(room.game.selections).length===room.players.size) resolveSelections(room);
  });
  socket.on("game:action",(data,ack=()=>{})=>{
    const room=rooms.get(socket.data.roomCode); const p=room&&playerBySocket(room,socket);
    if(!room||!p||room.game?.phase!=="event") return ack({ok:false,error:"Actions are not available now."});
    if(p.abilityUsed) return ack({ok:false,error:"Your character ability has already been used."});
    const action=String(data?.action||"");
    if(action==="ability") {
      if(room.game.event?.effect==="noSwap" && ["berry","bloo"].includes(p.character)) return ack({ok:false,error:"This event blocks your ability this round."});
      if(p.character==="choco" || p.character==="honey") { p.shield=true; p.abilityUsed=true; }
      else if(p.character==="mango") {
        const alternatives=events.filter(e=>e.id!==room.game.event?.id);
        room.game.event=pick(alternatives.length?alternatives:events);
        if(room.game.event.effect==="shield") for(const player of room.players.values()) player.shield=true;
        p.abilityUsed=true;
        io.to(room.code).emit("game:event",room.game.event);
      }
      else if(p.character==="bloo") {
        if(!p.ingredients.length) return ack({ok:false,error:"You need an ingredient to exchange."});
        const available=room.game.market.filter(i=>!Object.values(room.game.selections).includes(i.id));
        if(!available.length) return ack({ok:false,error:"No market ingredients remain to exchange."});
        p.ingredients.shift(); p.ingredients.push(pick(available)); p.abilityUsed=true;
      } else if(p.character==="berry") {
        const availableFruit=room.game.market.filter(i=>["strawberry","blueberry","mango"].includes(i.id)&&!Object.values(room.game.selections).includes(i.id));
        if(p.ingredients.length>=5) return ack({ok:false,error:"Your basket is full. Use or craft an ingredient first."});
        if(!availableFruit.length) return ack({ok:false,error:"No fruit remains in the market this round."});
        p.ingredients.push(pick(availableFruit)); p.abilityUsed=true;
      } else if(p.character==="cookie") { room.game.actions[p.id]="ability"; p.abilityUsed=true; }
      ack({ok:true}); privateState(room,p); broadcast(room);
    } else ack({ok:false,error:"Unknown action."});
  });
  socket.on("game:finish-turn",(_data,ack=()=>{})=>{
    const room=rooms.get(socket.data.roomCode);
    const p=room&&playerBySocket(room,socket);
    if(!room||room.game?.phase!=="event") return ack({ok:false,error:"Not in the event phase."});
    if(!p||p.id!==room.hostId) return ack({ok:false,error:"Only the host can end the event phase early."});
    ack({ok:true}); finishRound(room);
  });
  socket.on("room:leave",(_data,ack=()=>{})=>{
    const room=rooms.get(socket.data.roomCode); const p=room&&playerBySocket(room,socket);
    if(room&&p) {
      if(room.status==="waiting") {
        room.players.delete(p.id);
        if(room.players.size===0 || ![...room.players.values()].some(x=>!x.isBot)) closeRoom(room);
        else {
          if(room.hostId===p.id) {
            const successor=[...room.players.values()].find(x=>x.connected&&!x.isBot);
            room.hostId=successor?.id||null;
          }
          broadcast(room);
        }
       } else {
        p.connected=false;
        if(p.id===room.hostId) {
          const successor=[...room.players.values()].find(x=>x.connected&&!x.isBot&&x.id!==p.id);
          room.hostId=successor?.id||null;
        }
        broadcast(room);
      }
    }
    if(p) p.socketId=null;
    socket.leave(socket.data.roomCode||"");
    socket.data.roomCode=null; socket.data.playerId=null;
    ack?.({ok:true});
  });
  socket.on("room:close",(_data,ack=()=>{})=>{
    const room=rooms.get(socket.data.roomCode); const p=room&&playerBySocket(room,socket);
    if(!room||!p||p.id!==room.hostId) return ack({ok:false,error:"Only the host can close this room."});
    closeRoom(room); ack({ok:true});
  });
  socket.on("disconnect",()=>{
    const room=rooms.get(socket.data.roomCode); const p=room&&playerBySocket(room,socket);
    if(room&&p) {
      p.connected=false;
      if(p.id===room.hostId) {
        const successor=[...room.players.values()].find(x=>x.connected&&!x.isBot);
        room.hostId=successor?.id||null;
      }
      broadcast(room);
    }
  });
});
server.listen(PORT, "0.0.0.0", ()=>console.log(`🍡 Mochi Mayhem listening on port ${PORT}`));
function shutdown(signal) {
  console.log(`${signal} received. Closing Mochi Mayhem server...`);
  io.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
