// Map and guidance use device positions only. No vehicle feed is involved.
let streetMap, overlay, userDot, accuracyRing, tripBounds;
let watchId = null;
let generation = 0;
let bestRemaining, deviations, lastSample, staleTimer, follow;
let path, target, boarding, exitStop, finalWalk, rerouted;

function openMap() {
  if (!streetMap) {
    streetMap = L.map("streetMap", {maxZoom:19, minZoom:10, zoomSnap:0.5});
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom:19, attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).on("tileerror", () => { byId("tileWarning").hidden = false; }).addTo(streetMap);
    overlay = L.layerGroup().addTo(streetMap);
    setupMapControls();
    streetMap.on("dragstart", () => { follow = false; });
    byId("fit").onclick = () => {
      follow = false;
      streetMap.fitBounds(tripBounds, {
        paddingTopLeft:[window.innerWidth >= 760 ? 360 : 42, 86],
        paddingBottomRight:[46,48], maxZoom:16, animate:false
      });
    };
    byId("track").onclick = () => watchId === null ? startTracking() : stopTracking();
  }
  streetMap.invalidateSize();
  if (watchId === null) paintTrip();
}

function paintTrip() {
  overlay.clearLayers();
  const {points, stations} = tracks[direction];
  const i = from.selectedIndex;
  const j = i + to.selectedIndex + 1;
  boarding = platforms[direction][i];
  exitStop = platforms[direction][j];
  target = endPoint?.coords || exitStop;
  path = walkOnly ? [] : points.slice(stations[i], stations[j]+1);
  finalWalk = walkOnly;
  const start = startPoint?.coords || boarding;
  const fit = [start, ...path, target];
  const line = (coords, options) => L.polyline(coords, {interactive:false,...options}).addTo(overlay);
  line(points, {color:"#78889f",weight:4});
  if (path.length) line(path, {color:"#075bdc",weight:6});
  const walk = {color:"#702fc8",weight:4,dashArray:"4 8"};
  if (walkOnly) line([start,target],walk);
  else {
    if (startPoint) line([start,boarding],walk);
    if (endPoint) line([exitStop,target],walk);
  }
  function mark(point, label, color, permanent, side, name = label) {
    const text = document.createElement("span");
    text.textContent = label;
    L.circleMarker(point, {bubblingMouseEvents:false, radius:permanent ? 8 : 6, color:"white",weight:2,
      fillColor:color,fillOpacity:1}).bindTooltip(text,{permanent,direction:side})
      .on("click", () => selectPin(point, name)).addTo(overlay);
  }
  platforms[direction].forEach((point,k) => {
    const endpoint = !walkOnly && (k === i || k === j);
    const name = routes[direction][k];
    mark(point,endpoint ? (k === i ? "Board" : "Exit") : name,
      !walkOnly && k >= i && k <= j ? "#075bdc" : "#667489",endpoint,k===i?"left":"right",name);
  });
  if (startPoint) mark(start,"Start","#702fc8",false,"top");
  if (endPoint) mark(target,endPoint.name,"#702fc8",false,"top");
  if (walkOnly) byId("routeCaption").textContent = "Direct walk · " + (endPoint?.name || to.value);
  tripBounds = L.latLngBounds(fit);
  updatePanel();
  byId("fit").click();
  bestRemaining = Infinity;
  deviations = 0;
}

function message(text, warning=false) {
  byId("guidance").textContent = text;
  byId("guidance").classList.toggle("warning",warning);
}

function stopTracking() {
  endJourney();
  generation++;
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = null;
  clearTimeout(staleTimer);
  userDot?.remove();
  accuracyRing?.remove();
  byId("track").textContent = "Track my location";
  byId("directions").hidden = true;
  message("Tap a stop or drop a pin to plan a trip.");
}

function startTracking() {
  if (!navigator.geolocation) return message("Location unavailable. Use HTTPS and allow location.",true);
  const token = ++generation;
  lastSample = -Infinity;
  follow = true;
  rerouted = false;
  bestRemaining = Infinity;
  deviations = 0;
  byId("track").textContent = "Stop tracking";
  message("Waiting for a GPS fix…");
  watchId = navigator.geolocation.watchPosition(position => {
    if (token === generation) guide(position);
  }, error => {
    if (token !== generation) return;
    if (error.code === 1) {
      stopTracking();
      message("Location denied. Allow location in browser settings and try again.",true);
    } else message("GPS unavailable. Waiting for a new fix…",true);
  }, {enableHighAccuracy:true,maximumAge:0,timeout:15000});
}

function guide({coords,timestamp}) {
  const here = [coords.latitude,coords.longitude];
  clearTimeout(staleTimer);
  staleTimer = setTimeout(() => {
    userDot?.remove();
    accuracyRing?.remove();
    deviations = 0;
    message("Location is stale. Waiting for GPS…",true);
  },30000);
  if (coords.accuracy > 50 || Date.now()-timestamp > 30000 || !nearLine(here)) {
    userDot?.remove();
    accuracyRing?.remove();
    deviations = 0;
    return message(nearLine(here) ? "Waiting for more accurate GPS…" : "Outside the streetcar area.",true);
  }
  userDot ??= L.circleMarker(here,{radius:8,color:"white",weight:3,fillColor:"#007aff",fillOpacity:1}).bindTooltip("You");
  accuracyRing ??= L.circle(here,{weight:1,fillOpacity:0.12});
  accuracyRing.setLatLng(here).setRadius(coords.accuracy).addTo(streetMap);
  userDot.setLatLng(here).addTo(streetMap).bringToFront();
  if (follow) {
    if (lastSample === -Infinity) streetMap.setView(here,16,{animate:false});
    else streetMap.panTo(here,{animate:false});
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
    userDot.bringToFront();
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
  streetMap.on("click", ({latlng}) => selectPin([latlng.lat,latlng.lng], "Dropped pin"));
  byId("mapSearch").onclick = () => byId("find").click();
  byId("center").onclick = () => {
    if (watchId === null) return startTracking();
    follow = true;
    if (userDot && streetMap.hasLayer(userDot)) {
      streetMap.setView(userDot.getLatLng(),16);
    } else message("Waiting for GPS…");
  };
  byId("expand").onclick = () => {
    const steps = byId("steps");
    steps.hidden = !steps.hidden;
    byId("expand").setAttribute("aria-expanded",String(!steps.hidden));
    byId("sheet").scrollTop = 0;
    streetMap.invalidateSize({animate:false});
    if (!follow) byId("fit").click();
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
    li.textContent = text;
    return li;
  }));
}

function updatePanel() {
  byId("mapSearch").querySelector("span").textContent = endPoint?.name || "Search destinations";
  byId("google").href = "https://www.google.com/maps/dir/?api=1&destination=" +
    target.join(",") + "&travelmode=" + (walkOnly ? "walking" : "transit");
  updateSteps();
}

function refreshMapPlan() {
  if (tripGuide) stopTracking();
  streetMap.closePopup();
  byId("directions").hidden = true;
  rerouted = false;
  drawRoute();
  paintTrip();
  message(watchId === null ? "Tap a stop or drop a pin to plan a trip." : "Route updated. Tracking your location.");
}

function selectPin(coords, name) {
  follow = false;
  const panel = document.createElement("div");
  panel.textContent = name === "Dropped pin" ? name + " · " + coords.map(x=>x.toFixed(4)).join(", ") : name;
  if (nearLine(coords)) {
    for (const destination of [true,false]) {
      const button = document.createElement("button");
      button.textContent = destination ? "Directions here" : "Start here";
      button.onclick = () => {
        const place = {name,coords};
        if (destination) endPoint = place;
        else startPoint = place;
        planWalks();
        refreshMapPlan();
      };
      panel.append(button);
    }
  } else panel.textContent = "Outside the KC Streetcar area.";
  L.popup({autoPanPaddingTopLeft:[12,72]}).setLatLng(coords).setContent(panel).openOn(streetMap);
}
