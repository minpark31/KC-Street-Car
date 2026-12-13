// Optional foreground navigation. The ordinary GPS watch never requests walking routes.
let tripGuide = null;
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
  clearWalking(tripGuide);
  tripGuide = null;
  window.speechSynthesis?.cancel();
  byId("phase").hidden = byId("stopAlert").hidden = true;
  byId("navigate").hidden = byId("privacy").hidden = false;
  byId("track").hidden = false;
}

function notifyRider(text) {
  const alert = byId("stopAlert");
  alert.textContent = text;
  alert.hidden = false;
  byId("sheet").scrollTop = 0;
  navigator.vibrate?.([250,120,250]);
  if (window.speechSynthesis) {
    speechSynthesis.cancel();
    const notice = new SpeechSynthesisUtterance(text);
    notice.lang = "en-US";
    speechSynthesis.speak(notice);
  }
}

byId("navigate").onclick = () => {
  if (!navigator.geolocation) return message("Location access requires HTTPS.",true);
  if (watchId !== null) stopTracking();
  tripGuide = {stage:walkOnly ? "final" : "approach", warned:false, nearBoard:false,
    first:from.selectedIndex, last:from.selectedIndex + to.selectedIndex + 1,
    index:0, offPath:0, best:Infinity, reverse:0, retry:0};
  byId("navigate").hidden = byId("privacy").hidden = true;
  byId("phase").hidden = walkOnly;
  byId("phase").textContent = "I’m on board";
  if (!byId("steps").hidden) byId("expand").click();
  byId("sheet").scrollTop = 0;
  startTracking();
  byId("track").textContent = "End trip";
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
  g.slow = 0;
  byId("phase").textContent = "I’m off";
  message("Riding toward " + to.value + ". Keep Map open for your stop alert.");
  if (g.last === g.first+1) nextStop(g);
}

function nextStop(g) {
  if (g.warned) return;
  g.warned = true;
  notifyRider("Next stop: " + to.value + ". Get ready to exit.");
}

function beginFinal(g) {
  clearWalking(g);
  g.stage = "final";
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
        notifyRider("Exit here at " + to.value + ".");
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
    return message("Near your destination. Check the entrance.");
  }
  walking(g,target,endPoint?.name || to.value);
}

// OSRM may leave a sidewalk unnamed. Use a nearby centerline as a
// landmark only, favoring roads aligned with the outgoing walking step.
function nearbyStreet(step) {
  const [lon,lat] = step.maneuver.location;
  const angle = step.maneuver.bearing_after * Math.PI / 180;
  let best = Infinity, name = "";
  for (const [street,lines] of Object.entries(streetLines)) {
    for (const line of lines) {
      for (let i=1; i<line.length; i++) {
        const [x,y] = line[i-1], [u,v] = line[i];
        if (lon < Math.min(x,u)-0.0005 || lon > Math.max(x,u)+0.0005 ||
            lat < Math.min(y,v)-0.0004 || lat > Math.max(y,v)+0.0004) continue;
        const dx = (u-x)*86500, dy = (v-y)*111000;
        const length = Math.hypot(dx,dy);
        if (!length) continue;
        const a = (lon-x)*86500, b = (lat-y)*111000;
        const t = Math.max(0, Math.min(1,(a*dx+b*dy)/(length*length)));
        const meters = Math.hypot(a-t*dx,b-t*dy);
        const skew = Math.abs(dx*Math.cos(angle)-dy*Math.sin(angle))/length;
        const score = meters + 17*skew;
        if (meters <= 36 && score < best) {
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
  const current = instruction(g.steps[match],name);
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
    const steps = route.legs[0].steps;
    if (steps.length<2 || data.waypoints.some(p=>p.distance>75)) throw Error();
    labelStreets(steps);
    g.steps = steps;
    g.closest = Infinity;
    g.line = L.polyline(route.geometry.coordinates.map(([x,y])=>[y,x]),
      {color:"#7339ca",weight:6,interactive:false}).addTo(streetMap);
    userDot?.bringToFront();
    byId("turns").hidden = false;
    byId("turns").open = true;
    byId("sheet").scrollTop = 0;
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
