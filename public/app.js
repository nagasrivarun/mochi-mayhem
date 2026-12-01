const socket = io();
const $ = id => document.getElementById(id);
const chars = [
  {id:"berry",name:"Berry",emoji:"🍓",desc:"Extra fruit pick"},
  {id:"choco",name:"Choco",emoji:"🍫",desc:"Ingredient shield"},
  {id:"mango",name:"Mango",emoji:"🥭",desc:"Reroll an event"},
  {id:"bloo",name:"Bloo",emoji:"🫐",desc:"Swap an ingredient"},
  {id:"cookie",name:"Cookie",emoji:"🍪",desc:"+2 craft bonus"},
  {id:"honey",name:"Honey",emoji:"🍯",desc:"Ingredient-loss shield"}
];
const foods = {strawberry:["🍓","Strawberry"],blueberry:["🫐","Blueberry"],mango:["🥭","Mango"],cream:["🍦","Cream"],chocolate:["🍫","Chocolate"],cookie:["🍪","Cookie"],mochi:["🍡","Mochi"],honey:["🍯","Honey"]};
const recipeBook = [
  {id:"berry-mochi",name:"Berry Mochi",needs:["strawberry","mochi"],points:8,emoji:"🍓🍡"},
  {id:"choco-cookie",name:"Choco Cookie",needs:["chocolate","cookie"],points:9,emoji:"🍫🍪"},
  {id:"tropical-dream",name:"Tropical Dream",needs:["mango","honey","cream"],points:14,emoji:"🥭🍯🍦"},
  {id:"blueberry-cloud",name:"Blueberry Cloud",needs:["blueberry","cream"],points:10,emoji:"🫐🍦"},
  {id:"honey-mochi",name:"Honey Mochi",needs:["honey","mochi"],points:9,emoji:"🍯🍡"},
  {id:"choco-mango",name:"Choco Mango",needs:["chocolate","mango"],points:11,emoji:"🍫🥭"}
];
let selectedCharacter="berry", room=null, myId=null, mySecret=null, myInventory=[], selectedIngredient=null, timerInterval=null, soundOn=true, saved=null, rejoining=false;
try { saved=JSON.parse(localStorage.getItem("mochiSession")||"null"); } catch { localStorage.removeItem("mochiSession"); }
function showScreen(id){document.querySelectorAll(".screen").forEach(s=>s.classList.remove("active"));$(id).classList.add("active");window.scrollTo({top:0,behavior:"smooth"});}
function toast(msg){const t=$("toast");t.textContent=msg;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),2400);}
function error(id,msg){$(id).textContent=msg||"";}
function emitAck(event,data,timeoutMs=7000){
  return new Promise(resolve=>{
    if(!socket.connected) return resolve({ok:false,error:"Not connected to the game server. Check your internet connection and retry."});
    let settled=false;
    const timer=setTimeout(()=>{if(!settled){settled=true;resolve({ok:false,error:"The server took too long to respond. Please try again."});}},timeoutMs);
    socket.emit(event,data||{},res=>{if(!settled){settled=true;clearTimeout(timer);resolve(res||{ok:false,error:"The server returned an empty response."});}});
  });
}
function setBusy(button,busy,label){
  if(!button.dataset.originalLabel) button.dataset.originalLabel=button.innerHTML;
  button.disabled=busy;
  button.setAttribute("aria-busy",String(busy));
  button.innerHTML=busy?`<span class="button-spinner" aria-hidden="true"></span>${label||"Please wait..."}`:button.dataset.originalLabel;
}
function drawCharacters(){ $("characterGrid").innerHTML=chars.map(c=>`<button class="character-card ${c.id===selectedCharacter?"selected":""}" data-char="${c.id}"><span class="char-emoji">${c.emoji}</span><b>${c.name}</b><small>${c.desc}</small></button>`).join("");document.querySelectorAll("[data-char]").forEach(b=>b.onclick=()=>{selectedCharacter=b.dataset.char;drawCharacters();});}
function getIdentity(){return {name:$("nickname").value.trim(),character:selectedCharacter};}
function setSession(code,sessionToken){const roomCode=code||room?.code;if(!roomCode||!sessionToken)return;saved={code:roomCode,sessionToken};localStorage.setItem("mochiSession",JSON.stringify(saved));}
function clearSession(){saved=null;localStorage.removeItem("mochiSession");}
function renderRoom(r){room=r;$("lobbyCode").textContent=r.code;$("playerCount").textContent=`${r.players.length}/4`;$("lobbyPlayers").innerHTML=r.players.map(p=>{const c=chars.find(x=>x.id===p.character)||chars[0];return `<div class="player-slot"><span class="avatar">${c.emoji}</span><b>${escapeHtml(p.name)}</b><small>${p.connected?"● Connected":"○ Reconnecting..."}</small>${p.id===r.hostId?'<span class="host-tag">HOST</span>':p.isBot?'<span class="host-tag">BOT</span>':""}</div>`;}).join("")+Array.from({length:4-r.players.length},()=>'<div class="player-slot empty-slot">＋ Waiting for chef</div>').join("");const host=myId===r.hostId;$("startBtn").style.display=host?"block":"none";$("startBtn").disabled=!host||(r.connectedPlayers??r.players.filter(p=>p.connected).length)<2||r.status!=="waiting";$("waitingNote").textContent=(r.connectedPlayers??r.players.filter(p=>p.connected).length)<2?"✨ Waiting for at least two connected snack lovers...":host?"🎉 Your squad is ready! Start when everyone is in.":"🍡 Waiting for the host to start the festival...";}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
async function createRoom(){
  const id=getIdentity();error("setupError","");
  if(!id.name)return error("setupError","Please enter your nickname.");
  if(id.name.length<2)return error("setupError","Nickname must contain at least 2 characters.");
  setBusy($("createBtn"),true,"Creating room...");
  try{const res=await emitAck("room:create",{...id,mode:"friends"});if(!res?.ok){error("setupError",res?.error||"Could not create room.");return;}myId=res.playerId;setSession(res.code,res.sessionToken);showScreen("lobbyScreen");}
  catch(e){error("setupError","Unexpected error. Please refresh and try again.");console.error(e);}
  finally{setBusy($("createBtn"),false);}
}
async function createBotRoom(){
  const id=getIdentity();error("setupError","");
  if(!id.name)return error("setupError","Please enter your nickname.");
  if(id.name.length<2)return error("setupError","Nickname must contain at least 2 characters.");
  setBusy($("botBtn"),true,"Finding a snack rival...");
  try{
    const res=await emitAck("room:create",{...id,mode:"bot"});
    if(!res?.ok){error("setupError",res?.error||"Could not start bot match.");return;}
    myId=res.playerId;setSession(res.code,res.sessionToken);showScreen("lobbyScreen");
    const started=await emitAck("game:start");
    if(!started?.ok)error("lobbyError",started.error||"Could not start bot match.");
  }catch(e){error("setupError","Could not start bot match. Please retry.");console.error(e);}
  finally{setBusy($("botBtn"),false);}
}
async function joinRoom(){
  const id=getIdentity();error("setupError","");
  if(!id.name)return error("setupError","Please enter your nickname.");
  if(id.name.length<2)return error("setupError","Nickname must contain at least 2 characters.");
  const code=$("roomCode").value.trim().toUpperCase();
  if(code.length!==6)return error("setupError","Enter the 6-character room code.");
  setBusy($("joinBtn"),true,"Joining...");
  try{const res=await emitAck("room:join",{...id,code});if(!res?.ok){error("setupError",res?.error||"Could not join room.");return;}myId=res.playerId;setSession(res.code,res.sessionToken);showScreen("lobbyScreen");}
  catch(e){error("setupError","Unexpected error. Please retry.");console.error(e);}
  finally{setBusy($("joinBtn"),false);}
}
function renderRecipeBook(){
  const inventoryIds=new Set(myInventory.map(item=>item.id));
  const cards=recipeBook.map(recipe=>{
    const have=recipe.needs.filter(id=>inventoryIds.has(id)).length;
    const complete=have===recipe.needs.length;
    const secret=mySecret?.id===recipe.id;
    const needText=recipe.needs.map(id=>`${foods[id][0]} ${foods[id][1]}`).join(" + ");
    return `<article class="recipe-card ${complete?"recipe-ready":""} ${secret?"recipe-secret-match":""}">
      <div class="recipe-card-top"><span class="recipe-emoji">${recipe.emoji}</span><span class="recipe-points">${recipe.points}${secret?"+4":""} pts</span></div>
      <b>${recipe.name}</b><small class="recipe-needs">${needText}</small>
      <div class="recipe-progress"><span style="width:${Math.round(have/recipe.needs.length*100)}%"></span></div>
      <div class="recipe-status">${complete?"✨ Ready to craft":`${have}/${recipe.needs.length} ingredients`}${secret?" · 🎁 Your secret recipe":""}</div>
    </article>`;
  }).join("");
  $("recipeBook").innerHTML=`<div class="recipe-book-grid">${cards}</div><p class="recipe-book-note">Recipes are checked automatically at the end of each round. Only one recipe is crafted per round; used ingredients leave your basket.</p>`;
}
function showTutorial(force=false){
  if(!force && localStorage.getItem("mochiTutorialSeen")==="yes") return;
  $("tutorialOverlay").classList.remove("hidden");
  $("tutorialContinue").focus();
}
function hideTutorial(){
  $("tutorialOverlay").classList.add("hidden");
  localStorage.setItem("mochiTutorialSeen","yes");
}
function renderGame(r){$("roundNumber").textContent=r.round;$("scorePlayers").innerHTML=r.players.slice().sort((a,b)=>b.score-a.score).map(p=>`<div class="score-player"><span class="avatar">${(chars.find(c=>c.id===p.character)||chars[0]).emoji}</span><b>${escapeHtml(p.name)}</b><strong>${p.score}</strong></div>`).join("");const me=r.players.find(p=>p.id===myId);if(me){$("inventoryCount").textContent=`${myInventory.length}/5`;$("inventoryItems").innerHTML=myInventory.map(i=>`<span class="inventory-chip">${i.emoji} ${i.name}</span>`).join("")||'<small>Empty basket — go shopping!</small>';}renderRecipeBook();if(mySecret){$("secretRecipe").innerHTML=`<small>YOUR SECRET RECIPE</small><b>${mySecret.emoji} ${mySecret.name} · ${mySecret.points} pts</b><small>${mySecret.needs.map(n=>foods[n][0]).join(" + ")}</small>`;}
  const isHost=myId===r.hostId;
  $("abilityBtn").classList.toggle("hidden",r.phase!=="event");
  $("finishTurnBtn").classList.toggle("hidden",r.phase!=="event"||!isHost);
  if(r.phase==="selection"){ $("phaseBanner").innerHTML='<span>🧺</span><div><b>Pick an ingredient!</b><small>Choose one item from the market.</small></div><div class="timer" id="timer">30</div>';$("eventCard").classList.add("hidden");$("finishTurnBtn").classList.add("hidden");$("marketGrid").innerHTML=r.market.map(i=>{const taken=(r.takenIngredients||[]).includes(i.id);return `<button class="ingredient-card ${selectedIngredient===i.id?"selected":""}" data-food="${i.id}" ${selectedIngredient||taken?"disabled":""} ${taken?'aria-label="'+i.name+' already taken"':""}><span class="food">${i.emoji}</span><b>${i.name}</b>${taken?'<small>Taken</small>':""}</button>`;}).join("");document.querySelectorAll("[data-food]").forEach(b=>{b.onclick=()=>selectIngredient(b.dataset.food);});}
  else if(r.phase==="event"){ $("phaseBanner").innerHTML='<span>🎪</span><div><b>Festival event!</b><small>Use your special power or get ready to craft.</small></div><div class="timer" id="timer">20</div>';$("marketGrid").innerHTML="";$("finishTurnBtn").classList.toggle("hidden",!isHost);$("eventCard").classList.remove("hidden");$("eventCard").innerHTML=r.event?`<span>${r.event.emoji}</span><div><b>${r.event.name}</b><small>${r.event.text}</small></div>`:"";$("abilityBtn").disabled=!!mySecret?.abilityUsed;}
  else if(r.phase==="reveal"||r.phase==="scoring"){ $("phaseBanner").innerHTML='<span>✨</span><div><b>Sweet moves are happening!</b><small>Recipe results are being counted.</small></div>';$("marketGrid").innerHTML="";$("finishTurnBtn").classList.add("hidden");}
  if(r.deadline) startTimer(r.deadline);
  $("selectionCount").textContent=`${r.phase==="selection"? "Choose one":r.phase} · ${r.players.length} chefs`;
}
function startTimer(deadline){clearInterval(timerInterval);timerInterval=setInterval(()=>{const el=$("timer");if(!el){clearInterval(timerInterval);return;}el.textContent=Math.max(0,Math.ceil((deadline-Date.now())/1000));if(Number(el.textContent)===0)clearInterval(timerInterval);},250);}
async function selectIngredient(id){selectedIngredient=id;const res=await emitAck("game:select",{ingredientId:id});if(!res?.ok){selectedIngredient=null;toast(res?.error||"Selection failed.");}else toast("Ingredient picked! Waiting for the squad...");if(room)renderGame(room);}
socket.on("room:state",r=>{
  room=r;
  if(r.status==="waiting"){renderRoom(r);if(myId)showScreen("lobbyScreen");}
  else if(r.status==="playing"){showScreen("gameScreen");renderGame(r);}
  else if(r.status==="finished"){if(!$("resultsScreen").classList.contains("active"))showScreen("resultsScreen");}
});
socket.on("game:private",d=>{mySecret=d.secretRecipe||null;if(mySecret)mySecret.abilityUsed=d.abilityUsed;myInventory=Array.isArray(d.inventory)?d.inventory:[];if(room&&$("gameScreen").classList.contains("active"))renderGame(room);});
socket.on("game:started",()=>{selectedIngredient=null;myInventory=[];toast("The festival has begun!");showTutorial();});
socket.on("game:notice",d=>{$("gameFeed").textContent=d.text;selectedIngredient=null;});
socket.on("game:selection-count",d=>{$("selectionCount").textContent=`${d.count}/${d.total} chefs picked`;});
socket.on("game:reveal",d=>{$("gameFeed").textContent=d.choices.map(c=>`${c.name} picked ${c.ingredient.emoji}`).join(" · ");selectedIngredient=null;});
socket.on("game:event",e=>{$("eventCard").classList.remove("hidden");$("eventCard").innerHTML=`<span>${e.emoji}</span><div><b>${e.name}</b><small>${e.text}</small></div>`;$("gameFeed").textContent=`Festival event: ${e.name}`;});
socket.on("game:round-results",d=>{$("gameFeed").textContent=d.results.map(r=>r.crafted.length?`${r.name} crafted ${r.crafted[0].name} (+${r.crafted[0].points})`:`${r.name}: no full recipe yet — keep collecting matching ingredients`).join(" · ");toast(`Round ${d.round} complete!`);});
socket.on("game:finished",d=>{clearInterval(timerInterval);$("winnerText").textContent=`${d.winner||"Everyone"} takes the sweetest crown!`; $("finalRanking").innerHTML=d.ranking.map(p=>`<div class="rank-row"><span class="medal">${["🥇","🥈","🥉"][p.rank-1]||"🍬"}</span><b>${escapeHtml(p.name)}</b><strong>${p.score} pts</strong></div>`).join("");showScreen("resultsScreen");});
socket.on("room:closed",()=>{clearSession();room=null;myId=null;toast("The host closed this room.");showScreen("homeScreen");});
socket.on("connect",async()=>{
  if(saved&&!rejoining){
    rejoining=true;
    const res=await emitAck("room:rejoin",saved,10000);
    if(res?.ok){myId=res.playerId;if(room){if(room.status==="waiting"){renderRoom(room);showScreen("lobbyScreen");}else if(room.status==="playing"){showScreen("gameScreen");renderGame(room);}}toast("Connected to your snack squad!");}
    else {clearSession();room=null;myId=null;showScreen("homeScreen");}
    rejoining=false;
  }
});
socket.on("disconnect",reason=>{clearInterval(timerInterval);$("gameFeed").textContent="Connection lost. Reconnecting...";if(reason==="io server disconnect")socket.connect();toast("Connection lost. Reconnecting…");});
socket.on("connect_error",err=>{console.error("Socket connection error:",err.message);toast("Unable to reach the game server. Retrying…");});
socket.on("error",payload=>{const msg=payload?.message||"A server error occurred.";toast(msg);console.error("Server error:",payload);});
window.addEventListener("error",event=>{console.error("Unexpected client error:",event.error);toast("Something went wrong. Refresh the page if the problem continues.");});
window.addEventListener("unhandledrejection",event=>{console.error("Unhandled async error:",event.reason);toast("An action failed. Please try again.");});
$("tutorialContinue").onclick=hideTutorial;
$("helpGameBtn").onclick=()=>showTutorial(true);
$("recipeBookToggle").onclick=()=>{const hidden=$("recipeBook").classList.toggle("hidden");$("recipeBookToggle").textContent=hidden?"Show recipes":"Hide recipes";$("recipeBookToggle").setAttribute("aria-expanded",String(!hidden));};
$("playBtn").onclick=()=>{drawCharacters();showScreen("setupScreen");};$("rulesBtn").onclick=()=>showScreen("rulesScreen");$("rulesPlay").onclick=()=>{drawCharacters();showScreen("setupScreen");};$("createBtn").onclick=createRoom;$("botBtn").onclick=createBotRoom;$("joinBtn").onclick=joinRoom;$("roomCode").oninput=e=>e.target.value=e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,"");$("nickname").addEventListener("keydown",e=>{if(e.key==="Enter")createRoom();});
$("startBtn").onclick=async()=>{error("lobbyError","");setBusy($("startBtn"),true,"Starting festival...");const r=await emitAck("game:start");if(!r?.ok)error("lobbyError",r?.error);setBusy($("startBtn"),false);};$("copyCode").onclick=async()=>{try{await navigator.clipboard.writeText(room.code);toast("Room code copied!");}catch{toast(`Room code: ${room.code}`);}};
$("leaveLobby").onclick=async()=>{await emitAck("room:leave");clearSession();room=null;myId=null;myInventory=[];showScreen("homeScreen");};$("finishTurnBtn").onclick=async()=>{const r=await emitAck("game:finish-turn");if(!r?.ok)toast(r?.error);};$("abilityBtn").onclick=async()=>{const r=await emitAck("game:action",{action:"ability"});if(!r?.ok)toast(r?.error);else toast("Character power activated!");};
$("homeBtn").onclick=async()=>{if(room)await emitAck("room:leave");clearSession();room=null;myId=null;mySecret=null;myInventory=[];showScreen("homeScreen");};
$("leaveGameBtn").onclick=async()=>{if(!confirm("Leave this match? Your seat will show as disconnected."))return;await emitAck("room:leave");clearSession();room=null;myId=null;mySecret=null;myInventory=[];showScreen("homeScreen");toast("You left the match.");};$("rematchBtn").onclick=async()=>{
  if(!room||myId!==room.hostId){toast("Ask the current host to start the rematch.");return;}
  showScreen("lobbyScreen");renderRoom({...room,status:"waiting",round:0,phase:"waiting"});
  const result=await emitAck("game:start");
  if(!result?.ok){toast(result.error||"Could not start rematch.");showScreen("resultsScreen");}
};let audioContext=null;
function playUiSound(freq=620){
  if(!soundOn)return;
  try{
    audioContext=audioContext||new (window.AudioContext||window.webkitAudioContext)();
    const oscillator=audioContext.createOscillator(),gain=audioContext.createGain();
    oscillator.type="sine";oscillator.frequency.setValueAtTime(freq,audioContext.currentTime);
    gain.gain.setValueAtTime(.045,audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(.001,audioContext.currentTime+.09);
    oscillator.connect(gain);gain.connect(audioContext.destination);oscillator.start();oscillator.stop(audioContext.currentTime+.09);
  }catch(e){console.debug("Audio feedback unavailable",e);}
}
document.addEventListener("click",e=>{if(e.target.closest("button")&&!e.target.closest("button").disabled)playUiSound( e.target.closest(".primary")?740:570);});
$("soundToggle").onclick=()=>{soundOn=!soundOn;$("soundToggle").textContent=soundOn?"🔊":"🔇";$("soundToggle").setAttribute("aria-label",soundOn?"Mute interface sounds":"Enable interface sounds");if(soundOn)playUiSound(780);};
$("brandHome").onclick=e=>{e.preventDefault();showScreen("homeScreen");};document.querySelectorAll("[data-screen]").forEach(b=>b.onclick=()=>showScreen(b.dataset.screen));
drawCharacters();
