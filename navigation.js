let streetMap, overlay, userDot, accuracyRing, tripBounds;
let watchId = null;
let generation = 0;
let bestRemaining, deviations, lastSample, staleTimer, follow;
let path, target, boarding, exitStop, finalWalk, rerouted;

function openMap() {
  if (!streetMap) {
    streetMap = L.map("streetMap", {tapHold:true, maxZoom:19, minZoom:10, zoomSnap:0.1});
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom:19, attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).on("tileerror", () => { byId("tileWarning").hidden = false; }).addTo(streetMap);
    overlay = L.layerGroup().addTo(streetMap);
    setupMapControls();
    streetMap.on("moveend zoomend resize",queueLabels);
    streetMap.on("dragstart", () => { follow = false; });
    byId("fit").onclick = () => {
      follow = false;
      streetMap.fitBounds(tripBounds, {
        paddingTopLeft:fullMap?[65,60]:[window.innerWidth >= 760 ? 375 : 70, 104],
        paddingBottomRight:fullMap?[74,65]:[74,wide.matches?58:resting+bottom+40], maxZoom:16, animate:!reduced.matches && streetMap.getZoom()!=null, duration:.32
      });
    };
    byId("track").onclick = () => watchId === null ? startTracking() : stopTracking();
  }
  settle(1,0,true);
  streetMap.invalidateSize();
  if (watchId === null) { paintTrip(); byId("sheetBody").scrollTop = 0; }
}

let walkPreview;
function clearPreview() {
  walkPreview?.abort();
  walkPreview = null;
  byId("walkStatus").hidden = true;
}

function previewLegs(legs, line) {
  clearPreview();
  const button = byId("previewWalk");
  const status = byId("walkStatus");
  button.hidden = !legs.length;
  button.disabled = false;
  button.textContent = "Walking routes";
  const gaps = legs.map(([a,b]) => line([a,b],{color:"#7933bd",dashArray:"2 8",weight:4}));
  button.onclick = async () => {
    const controller = new AbortController();
    walkPreview = controller;
    button.disabled = true;
    button.hidden = true;
    status.hidden = false;
    status.textContent = "Finding walking paths…";
    const labels = [];
    for (const [i,[a,b,label]] of legs.entries()) {
      if (i) await new Promise(resolve=>setTimeout(resolve,1100));
      if (controller.signal.aborted) return;
      const pair = [a,b].map(([lat,lon])=>lon.toFixed(5)+","+lat.toFixed(5)).join(";");
      const request = new AbortController();
      controller.signal.addEventListener("abort",()=>request.abort(),{once:true});
      const timer = setTimeout(()=>request.abort(),10000);
      try {
        const response = await fetch("https://routing.openstreetmap.de/routed-foot/route/v1/driving/"+pair+
          "?geometries=geojson&overview=full",{signal:request.signal,referrerPolicy:"no-referrer"});
        const data = await response.json();
        if (controller.signal.aborted) return;
        const route = data.routes[0];
        if (!response.ok || !route || data.waypoints.some(p=>p.distance>75)) throw Error();
        const coords = route.geometry.coordinates.map(([lon,lat])=>[lat,lon]);
        const layer = line(coords,{color:"#7339ca",weight:5}).bringToBack();
        overlay.removeLayer(gaps[i]);
        gaps[i] = layer;
        tripBounds.extend(layer.getBounds());
        const mins = walkMinutes(route.distance);
        if (label === "To stop") { firstWalk = mins; firstMeters = route.distance; }
        else { lastWalk = mins; lastMeters = route.distance; }
        showWalks();
        renderTimes();
        labels.push(label+" · "+mins+" min");
      } catch {
        if (controller.signal.aborted) return;
        labels.push(label+" unavailable");
      } finally { clearTimeout(timer); }
    }
    status.textContent = labels.join(" / ");
    button.disabled = false;
    button.textContent = "Retry walks";
    button.hidden = !labels.some(x=>x.endsWith("unavailable"));
    byId("fit").click();
  };
}

function paintTrip() {
  overlay.clearLayers();
  stopLabels=[];
  queueLabels();
  const {points, stations} = tracks[direction];
  const i = from.selectedIndex;
  const j = i + to.selectedIndex + 1;
  boarding = walkOnly ? walkingStation : platforms[direction][i];
  exitStop = walkOnly ? walkingStation : platforms[direction][j];
  target = endPoint?.coords || exitStop;
  path = walkOnly ? [] : points.slice(stations[i], stations[j]+1);
  finalWalk = walkOnly;
  const start = startPoint?.coords || boarding;
  if (startPoint && endPoint && watchId === null) message("Tap Start for live GPS guidance.");
  const fit = [start, ...path, target];
  const legs = walkOnly ? [[start,target,"Walk"]] :
    [[start,boarding,"To stop"],[exitStop,target,"From stop"]];
  const line = (coords, options) => L.polyline(coords, {interactive:false,...options}).addTo(overlay);
  line(points, {color:"#78889f",weight:4});
  if (path.length) line(path, {color:"#075bdc",weight:6});
  previewLegs(legs.filter(([a,b])=>distance(a,b)>10),line);
  if (startPoint && endPoint && !tripGuide && !byId("previewWalk").hidden) byId("previewWalk").click();
  function mark(point, label, color, permanent, side, name = label) {
    const text = document.createElement("span");
    text.textContent = label;
    const walk=color==="#702fc8";
    const priority=walk?1:permanent?0:color==="#075bdc"?2:3;
    text.className="station-name "+["transfer","walk-pin","on-route","other"][priority];
    const icon=L.divIcon({className:"station-anchor",html:text,iconSize:[0,0]});
    L.marker(point,{icon,pane:"tooltipPane",interactive:false,keyboard:false}).addTo(overlay);
    stopLabels.push({point,text,priority,side,name});
    L.circleMarker(point, {bubblingMouseEvents:false, radius:permanent ? 10 : 8, color:"white",weight:2,
      fillColor:color,fillOpacity:1})
      .on("click", () => selectPin(point, name)).addTo(overlay);
  }
  platforms[direction].forEach((point,k) => {
    const endpoint = !walkOnly && (k === i || k === j);
    const name = routes[direction][k];
    mark(point,endpoint ? (k === i ? "Board · " : "Exit · ")+name : name,
      !walkOnly && k >= i && k <= j ? "#075bdc" : "#667489",endpoint,"left",name);
  });
  if (startPoint && (walkOnly || distance(start,boarding)>10)) mark(start,"Start","#702fc8",true,start[1]<boarding[1]?"left":"right",startPoint.name);
  if (endPoint && (walkOnly || distance(target,exitStop)>10)) mark(target,"Finish","#702fc8",true,target[1]<exitStop[1]?"left":"right",endPoint.name);
  if (walkOnly) byId("routeCaption").textContent = "Direct walk · " + (endPoint?.name || to.value);
  tripBounds = L.latLngBounds(fit);
  updatePanel();
  streetMap.invalidateSize({animate:false});
  byId("fit").click();
  bestRemaining = Infinity;
  deviations = 0;
}

function message(text, warning=false) {
  byId("guidance").textContent = text;
  byId("guidance").classList.toggle("warning",warning);
}

// This marker always follows the rider's GPS, never a guessed vehicle ID.
const riderArt = {
  location: '<circle cx="16" cy="16" r="5" fill="white"/>',
  walking: '<circle cx="18" cy="6" r="2.6" fill="white"/><path d="M10 17l1-5 6-2 3 5 4 2M17 10l-2 8"/><path class="stride" d="M15 18l-2 5-5 4"/><path class="stride other" d="M15 18l5 4 2 6"/>',
  waiting: '<circle cx="16" cy="6" r="2.7" fill="white"/><path d="M10 19v-6q0-3 6-3t6 3v6M14 11v16m4-16v16M14 18h4"/>',
  riding: '<rect x="7" y="5" width="18" height="19" rx="5"/><path d="M8 16h16M14 9h4M12 24l-3 4m11-4 3 4M12 20h.2M20 20h.2"/>',
  arrived: '<path d="M7 16l6 6L25 9" stroke-width="4"/>'
};
let riderFix, riderFrame, restTimer;
function clearRider() {
  clearTimeout(restTimer);
  cancelAnimationFrame(riderFrame);
  riderFix=null;
  userDot?.remove();
  userDot=null;
}
function riderState(state,heading) {
  const el=userDot?.getElement();
  if (!el) return;
  if (el.dataset.state!==state) {
    el.dataset.state=state;
    el.setAttribute("aria-label","Your position · "+state);
    el.innerHTML='<div class="rider-face"><svg viewBox="0 0 32 32" aria-hidden="true">'+riderArt[state]+'</svg></div><i></i>';
  }
  const arrow=el.querySelector("i");
  arrow.hidden=!Number.isFinite(heading) || heading<0;
  if (!arrow.hidden) arrow.style.transform="rotate("+heading+"deg)";
}
function syncRider() {
  if (!riderFix) return;
  const {point,moving,heading}=riderFix;
  if (tripGuide?.stage==="ride") return riderState("riding",heading);
  if (tripGuide?.stage==="approach" && distance(point,boarding)<Math.max(22,Math.min(40,riderFix.accuracy+12))) return riderState("waiting");
  if (!tripGuide && distance(point,target)<40) return riderState("arrived");
  riderState(moving?"walking":tripGuide?"waiting":"location",moving?heading:null);
}
function updateRider(point,coords,time) {
  const prev=riderFix;
  const seconds=prev?(time-prev.time)/1000:0;
  const meters=prev?distance(point,prev.point):0;
  const reliable=seconds>0 && seconds<15 && meters>Math.max(3,(coords.accuracy+prev.accuracy)*.5);
  const speed=Number.isFinite(coords.speed) && coords.speed>=0?coords.speed:reliable?meters/seconds:0;
  const moving=speed>=(prev?.moving ? .35 : .6) && speed<3.2;
  const heading=Number.isFinite(coords.heading) && coords.heading>=0?coords.heading:
    reliable?Math.atan2((point[1]-prev.point[1])*86500,(point[0]-prev.point[0])*111000)*180/Math.PI+360:null;
  riderFix={point,time,moving,heading:speed>.3?heading:null,accuracy:coords.accuracy};
  clearTimeout(restTimer);
  restTimer=setTimeout(()=>{ if(riderFix){riderFix.moving=false;riderFix.heading=null;syncRider();} },6500);
  if (!streetMap.getPane("riderPane")) {
    const pane=streetMap.createPane("riderPane");
    pane.style.zIndex=680;
    pane.style.pointerEvents="none";
  }
  if (!userDot) userDot=L.marker(point,{icon:L.divIcon({className:"rider",iconSize:[44,44],iconAnchor:[22,22]}),
    pane:"riderPane",keyboard:false,interactive:false,zIndexOffset:2000}).on("move",queueLabels).addTo(streetMap);
  syncRider();
  cancelAnimationFrame(riderFrame);
  if (reduced.matches || !prev || meters>80 || seconds>10) return userDot.setLatLng(point);
  const start=userDot.getLatLng(), begin=performance.now();
  function step(now) {
    const t=Math.min(1,Math.max(0,(now-begin)/420)), u=t*(2-t);
    userDot.setLatLng([start.lat+(point[0]-start.lat)*u,start.lng+(point[1]-start.lng)*u]);
    if (t<1) riderFrame=requestAnimationFrame(step);
  }
  riderFrame=requestAnimationFrame(step);
}

function stopTracking() {
  endJourney();
  generation++;
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = null;
  clearTimeout(staleTimer);
  clearRider();
  accuracyRing?.remove();
  byId("track").textContent = "GPS only";
  byId("sheetBody").scrollTop = 0;
  byId("directions").hidden = true;
  message("Drag the card down for full screen. Hold to drop a pin.");
}

function startTracking() {
  clearRider();
  if (!navigator.geolocation) return message("Location unavailable. Use HTTPS and allow location.",true);
  const token = ++generation;
  lastSample = -Infinity;
  follow = true;
  rerouted = false;
  bestRemaining = Infinity;
  deviations = 0;
  byId("track").textContent = "Stop tracking";
  message("Waiting for a GPS fix…");
  try { watchId = navigator.geolocation.watchPosition(position => {
    if (token === generation) guide(position);
  }, error => {
    if (token !== generation) return;
    if (error.code === 1) {
      stopTracking();
      message("Location denied. Allow location in browser settings and try again.",true);
    } else {
      stopTracking();
      message("GPS unavailable. Retry outdoors or use Walking routes without GPS.",true);
    }
  }, {enableHighAccuracy:true,maximumAge:5000,timeout:15000});
  } catch {
    stopTracking();
    message("GPS blocked. Allow location in your browser or use Walking routes.",true);
  }
}

function guide({coords,timestamp}) {
  const here = [coords.latitude,coords.longitude];
  clearTimeout(staleTimer);
  staleTimer = setTimeout(() => {
    clearRider();
    accuracyRing?.remove();
    deviations = 0;
    message("Location is stale. Waiting for GPS…",true);
  },30000);
  if (coords.accuracy > 50 || Date.now()-timestamp > 30000 || !nearLine(here)) {
    clearRider();
    accuracyRing?.remove();
    deviations = 0;
    return message(nearLine(here) ? "Waiting for more accurate GPS…" : "Outside the streetcar area.",true);
  }
  accuracyRing ??= L.circle(here,{weight:1,fillOpacity:0.12});
  accuracyRing.setLatLng(here).setRadius(coords.accuracy).addTo(streetMap);
  updateRider(here,coords,timestamp);
  if (follow) {
    if (lastSample === -Infinity) centerGPS(here,16);
    else centerGPS(here,streetMap.getZoom());
  }
  if (timestamp - lastSample < 3000) return;
  lastSample = timestamp;

  if (tripGuide) return advanceJourney(here,coords);
  const gap = distance(here,target);
  if (gap < 40) {
    byId("directions").hidden = true;
    deviations = 0;
    return message("Near your destination. Check the entrance.");
  }
  if (!finalWalk && distance(here,exitStop) < 55 && endPoint) {
    finalWalk = true;
    bestRemaining = Infinity;
    deviations = 0;
  }
  // Measure remaining travel along the selected shape rather than across bends.
  let remaining = gap;
  let nearest = Infinity;
  if (!finalWalk) {
    let tail = distance(exitStop,target);
    for (let k=path.length-1;k>=0;k--) {
      if (k < path.length-1) tail += distance(path[k],path[k+1]);
      const offset = distance(here,path[k]);
      if (offset < nearest) {
        nearest = offset;
        remaining = offset + tail;
      }
    }
  }
  bestRemaining = Math.min(bestRemaining,remaining);
  deviations = remaining > bestRemaining + Math.max(85,coords.accuracy*3) ? deviations+1 : 0;
  if (deviations >= 3) {
    startPoint = {name:"Current location",coords:here};
    planWalks();
    drawRoute();
    paintTrip();
    rerouted = true;
    follow = false;

    nearest = Infinity;
  }
  const goal = finalWalk ? target : boarding;
  const link = byId("directions");
  link.hidden = !finalWalk && nearest < 65;
  link.href = "https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=" + goal.join(",");
  const bound = direction === "north" ? "northbound" : "southbound";
  const instruction = finalWalk ? "Walk toward " + (endPoint?.name || to.value) :
    nearest < 65 ? "Check that you’re heading " + bound + " toward " + to.value :
    "Head to " + from.value + " for the " + bound + " streetcar to " + to.value;
  message((rerouted ? "Possible wrong direction. Route updated. " : "") + instruction + ".",rerouted);
}

function setupMapControls() {
  new ResizeObserver(() => {
    if (!byId("view-map").hidden) streetMap.invalidateSize({animate:false});
  }).observe(byId("streetMap"));
  installMapToggle();
  byId("mapSearch").onclick = () => byId("find").click();
  byId("center").onclick = () => {
    if (watchId === null) return startTracking();
    follow = true;
    if (userDot && streetMap.hasLayer(userDot)) {
      centerGPS(userDot.getLatLng(),16);
    } else message("Waiting for GPS…");
  };

}

function updateSteps() {
  const items = [];
  if (firstWalk) items.push("Walk to " + from.value + " · " + firstWalk + " min");
  if (!walkOnly) {
    items.push("Wait at " + from.value + " · " + byId("wait").textContent);
    items.push("Ride " + (direction === "north" ? "northbound" : "southbound") +
      " to " + to.value + " · " + byId("distance").textContent + " · " + byId("ride").textContent);
  }
  if (lastWalk || walkOnly) items.push("Walk to " + (endPoint?.name || to.value) + " · " + lastWalk + " min");
  const list = byId("itinerary");
  if (list.dataset.summary === items.join("|")) return;
  list.dataset.summary = items.join("|");
  list.replaceChildren(...items.map(text => {
    const li = document.createElement("li");
    li.classList.toggle("onFoot",text.startsWith("Walk "));
    li.textContent = text;
    return li;
  }));
}

function updatePanel() {
  byId("mapSearch").querySelector("span").textContent = endPoint?.name || "Search destinations";
  byId("editStart").hidden = !startPoint;
  byId("editStart").textContent = "From " + (startPoint?.name || from.value) + " · Edit";
  byId("mapStops").hidden = walkOnly;
  for (const [id,source] of [["mapBoard",from],["mapExit",to]]) {
    const select = byId(id);
    select.replaceChildren(...Array.from(source.options,o=>o.cloneNode(true)));
    select.value = source.value;
    select.onchange = () => {
      source.value = select.value;
      source.dispatchEvent(new Event("change"));
      refreshMapPlan();
    };
  }
  byId("google").href = "https://www.google.com/maps/dir/?api=1" +
    (startPoint ? "&origin="+startPoint.coords.join(",") : "") + "&destination=" +
    target.join(",") + "&travelmode=" + (walkOnly ? "walking" : "transit");
  updateSteps();
}

function refreshMapPlan() {
  if (watchId===null) clearRider();
  settle(1,0,true);
  if (watchId !== null) stopTracking();
  streetMap.closePopup();
  byId("directions").hidden = true;
  rerouted = false;
  drawRoute();
  paintTrip();
  if (watchId !== null) message("Route updated. Tracking your location.");
}

function selectPin(coords, name) {
  pickingPin=false;
  follow = false;
  const panel = document.createElement("div");
  panel.textContent = name === "Dropped pin" ? name + " · " + coords.map(x=>x.toFixed(4)).join(", ") : name;
  if (nearLine(coords)) {
    for (const destination of [true,false]) {
      const button = document.createElement("button");
      button.textContent = destination ? "Directions here" : "Start here";
      button.onclick = () => {
        setFullMap(false);
        const place = {name,coords};
        if (destination) endPoint = place;
        else { cancelLocation(); startPoint = place; }
        selectedTrip(destination);
      };
      panel.append(button);
    }
  } else panel.textContent = "Outside the KC Streetcar area.";
  L.popup({autoPanPaddingTopLeft:[12,72]}).setLatLng(coords).setContent(panel).openOn(streetMap);
}

// The map pane moves the anchors. Only reposition text when space changes.
let stopLabels=[], labelFrame;
function queueLabels() {
  if (!labelFrame) labelFrame=requestAnimationFrame(layoutLabels);
}
function layoutLabels() {
  labelFrame=null;
  if (mapView.hidden || !stopLabels.length) return;
  const map=streetMap.getContainer(), frame=map.getBoundingClientRect();
  const zoom=streetMap.getZoom();
  const boxes=[];
  for (const el of mapView.querySelectorAll("#sheet,#mapSearch,#center,#fullToggle,.leaflet-control,.live-tram,.rider")) {
    if (getComputedStyle(el).visibility==="hidden") continue;
    const r=el.getBoundingClientRect();
    if (r.width) boxes.push(r);
  }
  const items=stopLabels.map(item=>{
    const r=item.text.parentElement.getBoundingClientRect();
    const x=r.left,y=r.top;
    boxes.push({left:x-10,right:x+10,top:y-10,bottom:y+10});
    return {...item,x,y,w:item.text.offsetWidth,h:item.text.offsetHeight};
  });
  for (const {text,x,y,w,h,priority,side,name} of items.sort((a,b)=>a.priority-b.priority)) {
    const major=["Riverfront","Union Station","City Market","Plaza","UMKC","Westport"].includes(name);
    const eligible=priority<2 || zoom>=(major?11:priority===2?13:14);
    let shown=false;
    if (eligible && x>=frame.left && x<=frame.right && y>=frame.top && y<=frame.bottom) {
      const gap=priority<2?28:18;
      const near=side==="left"?-w-gap:gap, far=side==="left"?gap:-w-gap;
      for (const [dx,dy] of [[near,-h/2],[far,-h/2],[-w-29,-h/2],[29,-h/2],[-w/2,-h-23],[-w/2,23],[near,-h-16],[far,16],[near,16],[far,-h-16],[Math.max(frame.left+6-x,Math.min(-w/2,frame.right-6-x-w)),28]]) {
        const left=x+dx,top=y+dy,right=left+w,bottom=top+h;
        if (left<frame.left+4 || right>frame.right-4 || top<frame.top+4 || bottom>frame.bottom-4) continue;
        if (boxes.some(b=>left<b.right+4 && right>b.left-3 && top<b.bottom+3 && bottom>b.top-3)) continue;
        boxes.push({left,right,top,bottom});
        text.style.transform="translate("+dx+"px,"+dy+"px)";
        shown=true;
        break;
      }
    }
    text.classList.toggle("shown",shown);
  }
}
