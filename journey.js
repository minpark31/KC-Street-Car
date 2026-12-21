// Optional foreground navigation. The ordinary GPS watch never requests walking routes.
let lastRouteRequest = -Infinity;

function clearWalking(g) {
  g.request?.abort();
  g.line?.remove();
  g.request = g.line = g.steps = null;
  g.offPath = g.index = 0;
  byId("streetStart").hidden = true;
  byId("turns").hidden = true;
  byId("turns").open = false;
  byId("directions").hidden = true;
}

function endJourney() {
  if (!tripGuide) return;
  stopSound();
  clearWalking(tripGuide);
  tripGuide = null;
  if (!byId("view-map").hidden) paintTrip();
  window.speechSynthesis?.cancel();
  byId("phase").hidden = byId("stopAlert").hidden = true;
  byId("navigate").hidden = byId("privacy").hidden = false;
  byId("track").hidden = false;
}

const approachMode=byId("approachMode");
approachMode.value=readLocal("kc-approach","on");
approachMode.onchange=()=>saveLocal("kc-approach",approachMode.value);
const alertMode = byId("alertMode");
try {
  const saved = localStorage.getItem("exitSound");
  if (["music","voice","off"].includes(saved)) alertMode.value = saved;
} catch {}
let audioContext, currentSound, soundToken = 0;
const buffers = new Map();

function stopSound() {
  soundToken++;
  currentSound?.stop();
  currentSound = null;
}

// Unlock audio during a user gesture, before a later GPS callback needs it.
function prepareSounds() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  audioContext ??= new Audio();
  if (audioContext.state !== "running") audioContext.resume().catch(()=>{});
  for (const key of ["prepare","exit","north","south"]) {
    if (buffers.has(key)) continue;
    const clip = fetch("KC-Orchestra-"+key+".mp3")
      .then(response => {
        if (!response.ok) throw Error("Missing cue");
        return response.arrayBuffer();
      }).then(data => audioContext.decodeAudioData(data))
      .catch(()=>{ buffers.delete(key); return null; });
    buffers.set(key,clip);
  }
}

async function playSound(key, preview=false) {
  stopSound();
  const token = soundToken;
  const status = byId("audioStatus");
  status.textContent = "";
  try {
    prepareSounds();
    const data = await buffers.get(key);
    if (token !== soundToken) return;
    if (!data || audioContext.state !== "running") throw Error("Audio unavailable");
    const source = audioContext.createBufferSource();
    source.buffer = data;
    source.connect(audioContext.destination);
    currentSound = source;
    source.onended = () => { if (currentSound === source) currentSound = null; };
    source.start();
  } catch {
    if (preview) status.textContent = "Audio unavailable. Tap again to retry.";
    else byId("stopAlert").textContent += " Sound unavailable.";
  }
}

alertMode.onchange = () => {
  stopSound();
  try { localStorage.setItem("exitSound",alertMode.value); } catch {}
};
for (const button of document.querySelectorAll("[data-cue]")) {
  button.onclick = () => playSound(button.dataset.cue,true);
}

function notifyRider(text, cue) {
  setFullMap(false);
  if (level===0) settle(1);
  const alert = byId("stopAlert");
  alert.textContent = text;
  alert.hidden = false;
  byId("sheetBody").scrollTop = 0;
  navigator.vibrate?.([250,120,250]);
  if (alertMode.value === "music") playSound(cue);
  if (alertMode.value === "voice" && window.speechSynthesis) {
    speechSynthesis.cancel();
    const notice = new SpeechSynthesisUtterance(text);
    notice.lang = "en-US";
    speechSynthesis.speak(notice);
  }
}

byId("navigate").onclick = () => {
  if (!navigator.geolocation) return message("Location access requires HTTPS.",true);
  if (watchId !== null) stopTracking();
  if (!walkOnly && alertMode.value === "music") { try { prepareSounds(); } catch {} }
  clearPreview();
  byId("previewWalk").hidden = true;
  byId("mapStops").hidden = true;
  tripGuide = {stage:walkOnly ? "final" : "approach", warned:false, nearBoard:false,
    first:from.selectedIndex, last:from.selectedIndex + to.selectedIndex + 1,
    index:0, offPath:0, best:Infinity, reverse:0, retry:0};
  byId("navigate").hidden = byId("privacy").hidden = true;
  byId("phase").hidden = walkOnly;
  byId("phase").textContent = "I’m on board";
  settle(1);
  byId("sheetBody").scrollTop = 0;
  startTracking();
  if (tripGuide) byId("track").textContent = "End trip";
};

byId("phase").onclick = () => {
  const g = tripGuide;
  if (!g) return;
  if (g.stage === "approach") board(g);
  else beginFinal(g);
  if (g.here && Date.now()-g.updated < 30000) advanceJourney(g.here,g.coords);
};

function board(g) {
  clearWalking(g);
  g.stage = "ride";
  g.ride = g.waitingFor || currentPick;
  syncRider();
  g.slow = 0;
  byId("phase").textContent = "I’m off";
  message("Riding toward " + to.value + ". Keep Map open for your stop alert.");
  if (g.last === g.first+1) nextStop(g);
}

function nextStop(g) {
  if (g.warned || g.atExit) return;
  g.warned = true;
  notifyRider("Next stop: " + to.value + ". Get ready to exit.","prepare");
}

function beginFinal(g) {
  clearWalking(g);
  g.stage = "final";
  syncRider();
  g.retry = 0;
  byId("phase").hidden = true;
  byId("stopAlert").hidden = true;
  message("Starting your final walk…");
}

function advanceJourney(here,coords) {
  const g = tripGuide;
  Object.assign(g,{here,coords,updated:Date.now()});
  const threshold = Math.max(22, Math.min(40,coords.accuracy+12));
  if (g.stage === "approach") {
    const gap = distance(here,boarding);
    if (gap <= threshold) {
      g.nearBoard = true;
      renderTimes();
      clearWalking(g);
      return message("At " + from.value + ". Board " + direction + "bound and tap I’m on board.");
    }
    if (g.nearBoard && coords.speed > 3 && path.some(p => distance(here,p)<35)) board(g);
    else return walking(g,boarding,from.value);
  }
  if (g.stage === "ride") {
    const gap = distance(here,exitStop);
    if (gap <= threshold) {
      if (!g.atExit) {
        g.atExit = true;
        notifyRider("Exit here at " + to.value + ".","exit");
      }
      if (coords.speed != null && coords.speed < 2.2 && ++g.slow >= 2) {
        beginFinal(g);
        return advanceJourney(here,coords);
      }
      return message("Tap I’m off when you leave the streetcar.");
    }
    g.slow = 0;
    if (g.atExit && gap < 120 && coords.speed != null && coords.speed < 2.2) {
      beginFinal(g);
      return advanceJourney(here,coords);
    }
    const shape = tracks[direction];
    let offset = Infinity, index = 0;
    path.forEach((point,k) => {
      const d = distance(point,here);
      if (d < offset) { offset=d; index=k; }
    });
    const progress = shape.stations[g.first]+index;
    const ahead=shape.stations.slice(g.first+1,g.last+1).filter(k=>k>progress);
    const count=Math.max(1,ahead.length);
    g.remaining=count+" stop"+(count>1?"s":"")+" left · Next "+routes[direction][g.last-count+1];
    const previous = platforms[direction][g.last-1];
    if (offset < 65 && (progress >= shape.stations[g.last-1] || distance(previous,here)<45)) nextStop(g);
    g.best = Math.min(g.best,gap);
    g.reverse = gap > g.best+Math.max(110,coords.accuracy*3) ? g.reverse+1 : 0;
    if (g.reverse>=3) {
      stopTracking();
      startPoint = {name:"Current location",coords:here};
      planWalks();
      refreshMapPlan();
      return message("Possible wrong direction. Trip recalculated. Check the next safe stop and restart navigation.",true);
    }
    return message("Riding " + direction + "bound · Exit at " + to.value + ". Keep Map open.");
  }
  if (distance(here,target) <= threshold) {
    stopTracking();
    updateRider(here,coords,Date.now());
    clearTimeout(restTimer);
    riderState("arrived");
    return message("Near your destination. Check the entrance.");
  }
  walking(g,target,endPoint?.name || to.value);
}

// OSRM may leave a sidewalk unnamed. Use a nearby centerline as a
// landmark only, favoring roads aligned with the outgoing walking step.
function nearbyStreet(step, radius = 36) {
  const [lon,lat] = step.maneuver.location;
  const angle = step.maneuver.bearing_after * Math.PI / 180;
  let best = Infinity, name = "";
  for (const [street,lines] of Object.entries(streetLines)) {
    for (const line of lines) {
      for (let i=1; i<line.length; i++) {
        const [x,y] = line[i-1], [u,v] = line[i];
        if (lon < Math.min(x,u)-radius/85000 || lon > Math.max(x,u)+radius/85000 ||
            lat < Math.min(y,v)-radius/110000 || lat > Math.max(y,v)+radius/110000) continue;
        const dx = (u-x)*86500, dy = (v-y)*111000;
        const length = Math.hypot(dx,dy);
        if (!length) continue;
        const a = (lon-x)*86500, b = (lat-y)*111000;
        const t = Math.max(0, Math.min(1,(a*dx+b*dy)/(length*length)));
        const meters = Math.hypot(a-t*dx,b-t*dy);
        const skew = Math.abs(dx*Math.cos(angle)-dy*Math.sin(angle))/length;
        const score = meters + (Number.isFinite(angle) ? 17*skew : 0);
        if (meters <= radius && score < best) {
          name = street;
          best = score;
        }
      }
    }
  }
  // The map uses Grand Boulevard for the Grand Avenue alias at Crown Center.
  if (name === "Grand Ave" && lat > 39.078 && lat < 39.085 && Math.abs(lon + 94.582) < 0.001) return "Grand Blvd";
  return name;
}

function labelStreets(steps) {
  for (const step of steps) {
    step.name = step.name?.trim() || "";
    if (!step.name && step.maneuver.type !== "arrive") step.nearby = nearbyStreet(step);
  }
  const start = steps[0];
  const label = byId("streetStart");
  label.textContent = start.name ? "Start on " + start.name :
    start.nearby ? "Start near " + start.nearby : "Start on an unnamed path";
  label.hidden = false;
}

// Ignore tiny platform offsets when determining the initial compass heading.
// Keep every coordinate, including curb ramps, in the displayed walking route.
function prepareWalk(steps) {
  const first = steps[0];
  if (first.maneuver.type === "depart") {
    const [x,y] = first.geometry.coordinates[0];
    for (const [u,v] of first.geometry.coordinates.slice(1)) {
      const east = (u-x)*86500, north = (v-y)*111000;
      if (Math.hypot(east,north) < 10) continue;
      first.maneuver.bearing_after = (Math.atan2(east,north)*180/Math.PI+360)%360;
      break;
    }
  }
  const result = [];
  for (let i=0; i<steps.length; i++) {
    const step = steps[i];
    const previous = result.at(-1);
    const jog = steps.slice(i,i+3);
    const exit = jog[2];
    // Merge only short, unnamed, alternating bends that resume the same path.
    if (previous && exit && step.distance <= 5 && jog[1].distance <= 5 &&
        jog.every(s => !s.name && s.maneuver.type === "turn" &&
          ["left","right"].includes(s.maneuver.modifier)) &&
        step.maneuver.modifier === exit.maneuver.modifier &&
        step.maneuver.modifier !== jog[1].maneuver.modifier &&
        Math.cos((step.maneuver.bearing_before-exit.maneuver.bearing_after)*Math.PI/180) > 0.97 &&
        !previous.name) {
      for (const part of jog) {
        previous.distance += part.distance;
        previous.geometry.coordinates.push(...part.geometry.coordinates.slice(1));
      }
      i += 2;
    } else result.push(step);
  }
  return result;
}

function instruction(step,goal) {
  const m = step.maneuver;
  const road = step.name ? " on " + step.name : step.nearby ? " near " + step.nearby : "";
  if (m.type === "arrive") return "Arrive at " + goal;
  if (m.type === "depart") {
    const points = ["north","northeast","east","southeast","south","southwest","west","northwest"];
    return "Head " + points[Math.round(m.bearing_after/45)%8] + road;
  }
  if (m.type.includes("roundabout")) return "At the roundabout, take " + (m.exit ? "exit " + m.exit : "the path") + road;
  const turn = m.modifier;
  if (turn === "uturn") return "Turn around" + road;
  if (!turn || turn === "straight") return "Continue straight" + road;
  const action = m.type === "fork" ? "Keep " + turn :
    turn.startsWith("slight ") ? "Bear " + turn.slice(7) : "Turn " + turn;
  return action + (step.name ? " onto " + step.name : road);
}

function walking(g,goal,name) {
  if (g.request) return;
  if (!g.steps) {
    if (Date.now() >= g.retry && Date.now()-lastRouteRequest >= 1500) requestWalk(g,goal,name);
    return;
  }
  // Match the GPS fix to nearby segments of the current or next walking steps.
  let best = Infinity, match = g.index;
  for (let i=g.index;i<Math.min(g.steps.length-1,g.index+4);i++) {
    const line = g.steps[i].geometry.coordinates;
    for (let k=1;k<line.length;k++) {
      const [x,y] = line[k-1], [u,v] = line[k];
      const dx = (u-x)*86500, dy = (v-y)*111000;
      const a = (g.here[1]-x)*86500, b = (g.here[0]-y)*111000;
      const t = Math.max(0,Math.min(1,(a*dx+b*dy)/(dx*dx+dy*dy || 1)));
      const d = Math.hypot(a-t*dx,b-t*dy);
      if (d < best) { best=d; match=i; }
    }
  }
  const next = g.steps[match+1];
  const meters = distance(g.here,next.maneuver.location.slice().reverse());
  g.closest = match === g.index ? Math.min(g.closest,meters) : meters;
  g.index = match;
  g.offPath = best > Math.max(35,g.coords.accuracy*1.5) || meters > g.closest+55 ? g.offPath+1 : 0;
  if (g.offPath >= 3 && Date.now()-lastRouteRequest > 10000) {
    clearWalking(g);
    return requestWalk(g,goal,name);
  }
  if (g.stage==="approach") {
    g.minutesLeft = walkMinutes(meters + g.steps.slice(match+1).reduce((a,s)=>a+(s.distance||0),0));
  }
  const segment = g.steps[match];
  const current = match === 0 ? instruction(segment,name) :
    "Continue " + (segment.name ? "on " + segment.name : segment.nearby ? "near " + segment.nearby : "along the path");
  const turn = instruction(next,name);
  const imminent = meters < 16;
  message((imminent ? "Now" : "In " + formatDistance(meters)) + " · " + turn);
  if (match > 0) {
    const step = g.steps[match];
    byId("streetStart").textContent = step.name ? "On " + step.name :
      step.nearby ? "Near " + step.nearby : current;
  }
  byId("turns").querySelectorAll("li").forEach((el,i) => {
    const active = imminent ? match+1 : match;
    el.hidden = i < match;
    if (i === match && match > 0) el.textContent = current;
    if (i === active) {
      if (!el.hasAttribute("aria-current")) el.parentElement.scrollTop = el.offsetTop;
      el.setAttribute("aria-current","step");
    }
    else el.removeAttribute("aria-current");
  });
}

async function requestWalk(g,goal,name) {
  const request = new AbortController();
  g.request = request;
  lastRouteRequest = Date.now();
  const timeout = setTimeout(()=>request.abort(),10000);
  message("Finding a walking route to " + name + "…");
  const pair = [g.here,goal].map(([lat,lon])=>lon.toFixed(5)+","+lat.toFixed(5)).join(";");
  try {
    const response = await fetch("https://routing.openstreetmap.de/routed-foot/route/v1/driving/"+pair+
      "?steps=true&geometries=geojson&overview=full",{signal:request.signal,referrerPolicy:"no-referrer"});
    if (!response.ok) throw Error();
    const data = await response.json();
    if (tripGuide !== g || g.request !== request) return;
    const route = data.routes[0];
    const steps = prepareWalk(route.legs[0].steps);
    if (steps.length<2 || data.waypoints.some(p=>p.distance>75)) throw Error();
    labelStreets(steps);
    g.steps = steps;
    g.closest = Infinity;
    g.line = L.polyline(route.geometry.coordinates.map(([x,y])=>[y,x]),
      {color:"#7339ca",weight:6,interactive:false}).addTo(streetMap);

    byId("turns").hidden = false;
    byId("turns").open = true;
    byId("sheetBody").scrollTop = 0;
    byId("turns").querySelector("summary").textContent = "Walk to "+name+" · "+formatDistance(route.distance)+" · OSRM";
    byId("turns").querySelector("ol").replaceChildren(...steps.map(step=>{
      const li = document.createElement("li");
      li.textContent = instruction(step,name)+(step.distance ? " · "+formatDistance(step.distance) : "");
      return li;
    }));
    g.request = null;
    walking(g,goal,name);
  } catch {
    if (tripGuide !== g || g.request !== request) return;
    clearWalking(g);
    g.retry = Date.now()+30000;
    message("Walking route unavailable. Check the map or use Google Maps.",true);
    byId("directions").href = "https://www.google.com/maps/dir/?api=1&travelmode=walking&destination="+goal.join(",");
    byId("directions").hidden = false;
  } finally {
    clearTimeout(timeout);
  }
}
