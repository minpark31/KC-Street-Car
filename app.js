// Full-length STCR patterns from RideKC static GTFS.
const mainStreet = [
  "UMKC", "Plaza", "Art Museums", "Southmoreland", "Westport", "Armour",
  "Union Hill", "WWI Museum & Memorial", "Union Station", "Crossroads",
  "Kauffman Center", "Power & Light", "Metro Center", "Library", "North Loop"
];
const routes = {
  north: [...mainStreet, "City Market", "River Market", "Riverfront"],
  south: ["Riverfront", "River Market", "Delaware", ...mainStreet.slice().reverse()]
};

const byId = id => document.getElementById(id);
const from = byId("origin");
const to = byId("destination");
let direction = "north";


function populate(select, names, preferred) {
  select.replaceChildren(...names.map(name => new Option(name, name)));
  if (names.includes(preferred)) select.value = preferred;
}

// Platform IDs in routes order, from RideKC GTFS route 601.
const platformIds = {
  north: [1630,1817,1816,1815,1814,1813,1812,1811,1619,1609,1610,1611,1612,1613,1614,1615,1599,1598],
  south: [1598,1600,1601,1602,1603,1604,1605,1606,1607,1608,1620,1621,1622,1623,1627,1628,1629,1630]
};
let live = {trips:[], cars:[]}, offset = 0, vehicleLayer, lastCars;

async function refreshLive() {
  try {
    const response = await fetch("/api/live", {signal: AbortSignal.timeout(15000)});
    if (!response.ok) throw Error();
    const data = await response.json();
    offset = data.now - Date.now()/1000;
    live = data;
  } catch {
    live = {trips:[], cars:[]};
  }
  renderTimes();
  setTimeout(refreshLive, 15000);
}

const markers = new Map();

// Animate only a confirmed vehicle's small forward movement along its GTFS shape.
function moveCar(entry, car) {
  const old=entry.car, marker=entry.marker;
  const end=[car.lat,car.lon], start=marker.getLatLng();
  entry.car=car;
  cancelAnimationFrame(entry.frame);
  const snap=()=>marker.setLatLng(end);
  if (!old || reduced.matches || mapView.hidden || document.hidden ||
      car.updated<=old.updated || car.updated-old.updated>45 ||
      distance([start.lat,start.lng],end)>550) return snap();
  const shape=tracks[car.direction===0?"north":"south"].points;
  const nearest=p=>shape.reduce((best,x,i)=>distance(p,x)<distance(p,shape[best])?i:best,0);
  const initial=[start.lat,start.lng], a=nearest(initial), b=nearest(end);
  if (b<a || distance(initial,shape[a])>60 || distance(end,shape[b])>60) return snap();
  const points=[initial,...shape.slice(a+1,b),end];
  const lengths=[0];
  for(let i=1;i<points.length;i++) lengths.push(lengths[i-1]+distance(points[i-1],points[i]));
  const length=lengths.at(-1), begin=performance.now();
  if (length<5 || length>600) return snap();
  function update(now) {
    const t=Math.min(1,(now-begin)/900);
    if (t>=1 || reduced.matches || mapView.hidden || document.hidden) return snap();
    const offset=length*t*t*(3-2*t);
    const i=lengths.findIndex(x=>x>offset);
    if (i<1) return snap();
    const u=(offset-lengths[i-1])/(lengths[i]-lengths[i-1]);
    marker.setLatLng(points[i].map((x,j)=>points[i-1][j]*(1-u)+x*u));
    entry.frame=requestAnimationFrame(update);
  }
  entry.frame=requestAnimationFrame(update);
}

// Keep the cab upright and put the direction indicator above or below it.
const streetcarIcons = ["north","south"].map(direction => L.divIcon({
  className:"live-tram "+direction,iconSize:[44,44],iconAnchor:[22,22],popupAnchor:[0,-19],
  html:`<svg aria-hidden="true" viewBox="0 0 44 44">
    <g fill="currentColor" stroke="white" stroke-width="2" stroke-linejoin="round">
      <path class="tram-tip" d="M15 9 22 1 29 9Z"/>
      <rect x="8" y="8" width="28" height="28" rx="9"/>
    </g>
    <path fill="white" d="M17 12h10q5 0 5 5v10q0 3-3 3h-1l2 3h-3l-2-3h-6l-2 3h-3l2-3h-1q-3 0-3-3V17q0-5 5-5Z"/>
    <g fill="currentColor">
      <rect x="18" y="13.5" width="8" height="2" rx="1"/>
      <rect x="14" y="17" width="16" height="7.5" rx="2"/>
      <circle cx="16" cy="27.3" r="1.5"/><circle cx="28" cy="27.3" r="1.5"/>
    </g>
    <path stroke="white" stroke-width="1.2" d="M22 17v8"/>
  </svg>`
}));

function showCars(cars) {
  if (!streetMap) return;
  const signature = JSON.stringify(cars);
  if (signature === lastCars) return;
  lastCars = signature;
  queueLabels();
  if (!vehicleLayer) vehicleLayer = L.layerGroup().addTo(streetMap);
  const keep=new Set();
  for (const car of cars) {
    const north = car.direction === 0;
    const key=car.direction+":"+(car.id || [car.lat,car.lon].join(","));
    keep.add(key);
    let entry=markers.get(key);
    if (!entry) {
      const label=north?"Northbound streetcar":"Southbound streetcar";
      const marker=L.marker([car.lat,car.lon], {
        icon:streetcarIcons[north?0:1],title:label,riseOnHover:true
      }).bindPopup(label).addTo(vehicleLayer);
      marker.getElement().setAttribute("aria-label",label);
      marker.on("move",queueLabels);
      entry={marker};
      markers.set(key,entry);
    }
    if (entry.car?.updated!==car.updated) moveCar(entry,car);
  }
  for (const [key,entry] of markers) if (!keep.has(key)) {
    cancelAnimationFrame(entry.frame);
    vehicleLayer.removeLayer(entry.marker);
    markers.delete(key);
    queueLabels();
  }
}

function renderTimes() {
  const now = Date.now()/1000 + offset;
  const fresh = item => Math.abs(now-item.updated) <= 90;
  showCars(live.cars.filter(fresh));
  const ids = platformIds[direction];
  const origin = ids[from.selectedIndex];
  const dest = ids[routes[direction].indexOf(to.value)];
  const trips = live.trips.filter(t => fresh(t) && t.direction === Number(direction==="south")
    && t.stops[origin]?.[1] >= now)
    .map(t => ({...t,depart:t.stops[origin][1], arrive:t.stops[dest]?.[0]}))
    .sort((a,b)=>a.depart-b.depart);
  const minutes = seconds => Math.ceil(seconds/60);
  const trip = smartDepartures(trips,now,origin,dest);
  const next = trip || trips[0];
  const clock = byId("clock");
  const nextTime = next ? String(minutes(next.depart-now)) : "–";
  if (clock.textContent !== nextTime) { clock.textContent=nextTime; reveal(clock); }
  byId("departure").textContent = walkOnly ? "" : trip ? "Departs in "+minutes(trip.depart-now)+" min" : "No live ETA";
  const wait = walkOnly ? 0 : trip ? Math.max(0,minutes(trip.depart-now)-firstWalk) : null;
  const ride = walkOnly ? 0 : trip ? minutes(trip.arrive-trip.depart) : null;
  const total = ride===null ? null : firstWalk+wait+ride+lastWalk;
  for (const [id,value] of Object.entries({wait,ride,rideTime:ride,total,mapTime:total}))
    byId(id).textContent = value===null ? "–" : value+" min";
  document.querySelector(".arrival .badge").textContent = trips.length?"LIVE":"–";
  document.querySelector("#view-map .badge").textContent = walkOnly?"WALK":trip?"LIVE":"–";
  byId("source").textContent = walkOnly ? "Estimated walking time" : trip ?
    "Swiftly · Live departures and estimated walking times" : "No live estimate for this trip";
  const g=tripGuide;
  if (g && g.stage!=="approach") {
    const riding=g.stage==="ride";
    const run=riding && g.ride?.trip && live.trips.find(t=>fresh(t) && t.trip===g.ride.trip && t.day===g.ride.day);
    const eta=run?.stops[dest]?.[0];
    const known=riding && eta>=now;
    byId("mapTime").textContent=known?minutes(eta-now)+" min":riding?"On board":"Walking";
    byId("departure").textContent=riding?"To "+to.value:"To destination";
    document.querySelector("#view-map .badge").textContent=known?"LIVE":riding?"RIDE":"WALK";
  }
  if (!byId("view-map").hidden) updateSteps();
}

function startTrip(destination) {
  const ahead = routes[direction].slice(from.selectedIndex + 1);
  populate(to, ahead, destination);
  byId("station").value = from.value;
  updateTrip();
}

function chooseDirection(next, origin, destination) {
  direction = next;
  populate(from, routes[next].slice(0, -1), origin);
  populate(byId("station"), routes[next].slice(0, -1), origin);
  byId("direction").value = direction;
  startTrip(destination);
}

// Approximate cumulative miles at the closest GTFS shape points.
const miles = {
  north: [0, .423, .733, .97, 1.469, 1.998, 2.49, 2.984, 3.396, 3.809, 4.122, 4.266, 4.465, 4.7, 4.834, 5.174, 5.374, 6.125],
  south: [.005, .806, 1.025, 1.296, 1.446, 1.664, 1.864, 2.051, 2.321, 2.701, 3.146, 3.664, 4.199, 4.705, 5.193, 5.396, 5.707, 6.129]
};

function updateTrip() {
  const stops = to.selectedIndex + 1;
  const points = platforms[direction];
  firstMeters = startPoint ? distance(startPoint.coords, points[from.selectedIndex]) : 0;
  lastMeters = endPoint ? distance(endPoint.coords, points[from.selectedIndex + stops]) : 0;
  firstWalk = walkMinutes(firstMeters);
  lastWalk = walkMinutes(lastMeters);
  showWalks();
  const path = miles[direction];
  const length = path[from.selectedIndex + stops] - path[from.selectedIndex];
  byId("pair").textContent = from.value + " – " + to.value;
  byId("distance").textContent = stops + (stops === 1 ? " stop" : " stops") + " (" + length.toFixed(1) + " mi)";
  for (const key of Object.keys(routes)) {
    const label = key === "north" ? "Northbound" : "Southbound";
    const option = byId("direction").querySelector('[value="' + key + '"]');
    option.textContent = key === direction ? label + " to " + to.value : label;
  }
  renderTimes();
}

function oppositeStop(name) {
  if (name === "City Market") return "Delaware";
  if (name === "Delaware") return "City Market";
  return name;
}

byId("reverse").onclick = () => {
  cancelLocation();
  const rows = [...byId("tripAddresses").children];
  const old = rows.map(row=>row.offsetTop);
  [startPoint, endPoint] = [endPoint, startPoint];
  const next = direction === "north" ? "south" : "north";
  if (walkOnly) planWalks();
  else chooseDirection(next, oppositeStop(to.value), oppositeStop(from.value));
  if (!reduced.matches) rows.forEach((row,i)=>{
    const delta=old[1-i]-row.offsetTop;
    row.querySelector("span").animate([{opacity:.2,transform:"translateY("+delta+"px)"},{opacity:1,transform:"none"}],
      {duration:280,easing:"cubic-bezier(.2,.8,.3,1)"});
  });
};
byId("direction").onchange = event => {
  if (event.target.value !== direction) byId("reverse").click();
};
byId("station").onchange = event => {
  from.value = event.target.value;
  startTrip(to.value);
};
from.onchange = () => startTrip(to.value);
to.onchange = updateTrip;

const screens = {planner: "home", stops: "stops", map: "map", more: "more"};

function drawRoute() {
  const names = routes[direction];
  const heading = direction === "north" ? "Northbound" : "Southbound";
  byId("stopHeading").textContent = heading + " stops";
  byId("routeCaption").textContent = heading + " · " +
    (walkOnly ? "Full route" : from.value + " → " + to.value);
  const first = walkOnly ? 0 : from.selectedIndex;
  const last = walkOnly ? names.length - 1 : first + to.selectedIndex + 1;
  byId("stopList").replaceChildren(...names.map((name, i) => {
    const active = i >= first && i <= last;
    const marker = walkOnly ? "" : i === first ? "Board" : i === last ? "Exit" : "";
    const item = document.createElement("li");
    item.textContent = name + (marker ? " · " + marker : "");
    item.classList.toggle("selected", active);
    return item;
  }));
}

for (const [id, screen] of Object.entries(screens)) {
  byId(id).onclick = () => {
    pickingPin=false;
    setFullMap(false);
    if (screen === "map" || screen === "stops") drawRoute();
    for (const [button, view] of Object.entries(screens)) {
      byId("view-" + view).hidden = view !== screen;
      byId(button).removeAttribute("aria-current");
    }
    byId(id).setAttribute("aria-current", "page");
    reveal(byId("view-"+screen));
    if (screen === "map") openMap();
    else { clearPreview(); stopTracking(); }
    window.scrollTo(0, 0);
  };
}

// Direction-specific platform coordinates in route order from RideKC GTFS.
const platforms = {
  north: [
    [39.035832, -94.584119],
    [39.041626, -94.586367],
    [39.045936, -94.586609],
    [39.049567, -94.586426],
    [39.056776, -94.586006],
    [39.06407, -94.585558],
    [39.071313, -94.585195],
    [39.078482, -94.584421],
    [39.08445, -94.583924],
    [39.09058, -94.583569],
    [39.094764, -94.583375],
    [39.097126, -94.583248],
    [39.100125, -94.583101],
    [39.103362, -94.583036],
    [39.105249, -94.582915],
    [39.108477, -94.581756],
    [39.110619, -94.581039],
    [39.117173, -94.572115]
  ],
  south: [
    [39.117173, -94.572115],
    [39.110246, -94.581659],
    [39.108848, -94.584417],
    [39.105236, -94.583146],
    [39.10305, -94.583139],
    [39.099829, -94.583256],
    [39.096872, -94.583399],
    [39.094329, -94.58353],
    [39.090282, -94.58372],
    [39.084903, -94.584179],
    [39.078566, -94.584645],
    [39.070761, -94.585426],
    [39.063441, -94.585788],
    [39.055969, -94.586212],
    [39.049071, -94.586639],
    [39.045893, -94.586873],
    [39.041626, -94.586367],
    [39.035832, -94.584119]
  ],
};
let startPoint = null;
let endPoint = null;
let firstMeters = 0;
let lastMeters = 0;
let firstWalk = 0;
let lastWalk = 0;
let walkOnly = false, walkingStation;
let gpsRequest = 0;

function distance([lat, lon], [y, x]) {
  // Local tangent-plane distance in meters around Kansas City.
  return Math.hypot((lat - y) * 111000, (lon - x) * 86500);
}

function nearLine(point) {
  return platforms.north.some(stop => distance(point, stop) < 16000);
}

function walkMinutes(meters) {
  return Math.ceil(meters / 80);
}

function formatDistance(meters) {
  return meters < 161 ? Math.round(meters / 0.3048) + " ft" : (meters / 1609.344).toFixed(2) + " mi";
}

function leg(id, heading, detail, meters, minutes, action) {
  const element = byId(id);
  element.hidden = false;
  const title = document.createElement("strong");
  title.textContent = heading;
  const description = document.createElement("span");
  description.textContent = detail;
  const value = document.createElement(action ? "button" : "strong");
  if (action) {
    value.textContent = action === "locate" ? "Use GPS" : "Add place";
    value.onclick = () => byId(action).click();
  } else {
    value.textContent = minutes + " min";
    description.textContent = formatDistance(meters) + " · " + detail;
  }
  element.replaceChildren(title, description, value);
}

const placeAddresses = new Map([
  ["Nelson-Atkins Museum of Art", "4525 Oak St, Kansas City, MO"],
  ["T-Mobile Center", "1407 Grand Blvd, Kansas City, MO"],
  ["Crown Center", "2450 Grand Blvd, Kansas City, MO"],
  ["Kauffman Center for the Performing Arts", "1601 Broadway Blvd, Kansas City, MO"],
  ["Union Station", "30 W Pershing Rd, Kansas City, MO"]
]);

function showAddress(row, label, point) {
  if (row.selection === point) return;
  row.selection = point;
  row.replaceChildren();
  const value = document.createElement("span");
  value.textContent = point?.name || (label==="From" ? "Choose starting point" : "Where to?");
  row.setAttribute("aria-label",label+" · "+value.textContent);
  row.append(value);
  if (!point) return;
  const detail = document.createElement("small");
  let address = point.address || placeAddresses.get(point.name);
  if (!address && typeof nearbyStreet === "function") {
    const street = nearbyStreet({maneuver:{location:[...point.coords].reverse()}}, 160);
    address = street ? "Near " + street + ", Kansas City, MO" : point.coords.map(x=>x.toFixed(5)).join(", ");
  }
  if (address && !point.name.includes(address)) {
    detail.textContent = address;
    value.append(detail);
  }
  if (detail.textContent) row.setAttribute("aria-label",label+" · "+point.name+", "+address);
}

function showWalks() {
  const preview = byId("stationPreview");
  preview.hidden = !!startPoint || !endPoint;
  preview.textContent = preview.hidden ? "" :
    "Preview from " + from.value + " station. Travel to the station is not included.";
  syncPlan();
  const rows = byId("tripAddresses").children;
  showAddress(rows[0], "From", startPoint);
  showAddress(rows[1], "To", endPoint);
  const active = startPoint || endPoint;
  byId("walking").hidden = !active;
  byId("walkInfo").textContent = "Walking: " + (firstWalk + lastWalk) + " min · " + formatDistance(firstMeters + lastMeters) +
    " total. Approximate at 3 mph.";
  byId("locate").textContent = startPoint?.name === "Current location" ? "◎ Refresh location" : "◎ Use current location";
  byId("locate").hidden = !!startPoint;
  byId("stationPair").textContent = walkOnly ? "Direct walk" : from.value+" → "+to.value;

  for (const [id,minutes] of [["walkIn",firstWalk],["walkOut",lastWalk]]) {
    const el=byId(id);
    el.textContent=minutes+" min";
    el.parentElement.hidden=id==="walkIn" ? walkOnly || !minutes : !walkOnly && !minutes;
  }
  byId("rideTime").parentElement.hidden=walkOnly;
  byId("reverse").disabled=walkOnly && !(startPoint && endPoint);
  document.querySelector(".arrival").hidden = walkOnly;
  document.querySelector(".journey").hidden = walkOnly;

  if (walkOnly) {
    byId("first").hidden = true;
    leg("last", "Direct walk", (startPoint?.name || from.value) + " → " +
      (endPoint?.name || to.value), lastMeters, lastWalk);
    return;
  }
  leg("first", "Walk to station", startPoint ? startPoint.name + " → " + from.value :
    (endPoint ? "Starting at " + from.value + " station" : "Set your starting location"), firstMeters, firstWalk, startPoint ? null : "locate");
  leg("last", "Walk from station", endPoint ? to.value + " → " + endPoint.name :
    "Set your final destination", lastMeters, lastWalk, endPoint ? null : "find");
}

function planWalks() {
  byId("notice").textContent = "";
  // Keep manual endpoints fixed and compare only valid directional platform pairs.
  let best;
  for (const [key, stops] of Object.entries(routes)) {
    const points = platforms[key];
    for (let i = 0; i < stops.length; i++) {
      if (!startPoint && stops[i] !== from.value) continue;
      for (let j = i; j < stops.length; j++) {
        if (!endPoint && stops[j] !== to.value) continue;
        const a = startPoint ? distance(startPoint.coords, points[i]) : 0;
        const b = endPoint ? distance(endPoint.coords, points[j]) : 0;
        if (!best || a + b < best.score) {
          best = { key, i, j, score: a + b };
        }
      }
    }
  }
  const { key, i, j } = best;
  walkOnly = i === j;
  if (walkOnly) {
    const point = platforms[key][i];
    walkingStation = point;
    firstWalk = 0;
    firstMeters = 0;
    lastMeters = distance(startPoint?.coords || point, endPoint?.coords || point);
    lastWalk = walkMinutes(lastMeters);
    byId("notice").textContent = "Both ends are closest to " + routes[key][i] + ". No streetcar needed.";
    document.querySelector(".controls").hidden = true;
    showWalks();
    renderTimes();
    return;
  }
  document.querySelector(".controls").hidden = false;
  chooseDirection(key, routes[key][i], routes[key][j]);
}

function resetWalks() {
  byId("viewRoute").disabled=false;
  gpsRequest++;
  byId("locate").disabled = false;
  startPoint = endPoint = null;
  firstMeters = lastMeters = firstWalk = lastWalk = 0;
  walkOnly = false;
  byId("notice").textContent = "";
  document.querySelector(".controls").hidden = false;
  showWalks();
  renderTimes();
}
byId("clear").onclick = resetWalks;

function cancelLocation() {
  byId("viewRoute").disabled=false;
  gpsRequest++;
  byId("locate").disabled = false;
}

function selectedTrip(destination) {
  if (destination && (!startPoint || (startPoint.name === "Current location" && Date.now() - startPoint.fixedAt > 30000))) {
    if (!byId("view-map").hidden) {
      streetMap.closePopup();
      byId("planner").click();
    }
    startPoint = null;
    // Recompute from the selected station before GPS can fail or time out.
    planWalks();
    locateStart();
    return;
  }
  planWalks();
  if (!byId("view-map").hidden) refreshMapPlan();

}

byId("viewRoute").onclick = () => {
  cancelLocation();
  byId("routeDetails").open=false;
  byId("map").click();
};
byId("useHere").onclick = () => { closePlace(); locateStart(); };
byId("editStart").onclick = () => openPlace(true);
byId("locate").onclick = () => locateStart();
function locateStart() {
  const request = ++gpsRequest;
  const status = byId("notice");
  const timer = setTimeout(() => failed({code:3}), 13000);
  function finish() {
    clearTimeout(timer);
    if (request !== gpsRequest) return false;
    cancelLocation();
    return true;
  }
  function failed(error) {
    if (!finish()) return;
    const reason = error?.code === 1 ? "Location blocked. Allow location for this site in Safari or your browser."
      : error?.code === 3 ? "GPS timed out." : "GPS is unavailable in this browser.";
    showWalks();
    status.textContent = reason + " Tap Choose starting point to use an address or map pin.";
  }
  byId("locate").disabled = true;
  byId("viewRoute").disabled=true;
  status.textContent = "Finding your location…";
  function found({coords}) {
    if (!finish()) return;
    const point = [coords.latitude, coords.longitude];
    if (!nearLine(point)) {
      showWalks();
      status.textContent = "Outside the KC Streetcar area. Tap Choose starting point to plan from Kansas City.";
      return;
    }
    if (endPoint?.name === "Current location") endPoint = null;
    startPoint = {name:"Current location", coords:point, fixedAt:Date.now()};
    planWalks();
    if (!walkOnly) status.textContent = "Location found. Board at " + from.value + ".";
    if (coords.accuracy > 200) status.textContent += " Low GPS accuracy. Check your station.";
    if (!byId("view-map").hidden) refreshMapPlan();

  }
  try {
    navigator.geolocation.getCurrentPosition(found, failed, {enableHighAccuracy:true, timeout:12000, maximumAge:30000});
  } catch { failed(); }
};

const search = byId("search");
const input = byId("query");
const resultTitle = byId("resultTitle");
const landmarks = [
  { name:"UMKC Conservatory", address:"4949 Cherry St, Kansas City, MO 64110", coords:[39.03698,-94.57939], aliases:["James C. Olson Performing Arts Center","Olson PAC"] },
  { name:"Nelson-Atkins Museum of Art", coords:[39.0449664,-94.5809582] },
  { name:"T-Mobile Center", coords:[39.0973,-94.5803] },
  { name:"Crown Center", coords:[39.0823,-94.5821] },
  { name:"Kauffman Center for the Performing Arts", coords:[39.094,-94.5876] }
];
let lookup, choosingStart = false;

function closePlace() {
  cancelSearch();
  if (search.close) search.close();
  else search.removeAttribute("open");
}
byId("cancelPlace").onclick = closePlace;
byId("pickMap").onclick = () => {
  closePlace();
  byId("map").click();
  pickingPin=true;
  message(choosingStart ? "Tap the map, then Start here." : "Tap the map, then Directions here.");
};

function suggestions(places, title, append = false) {
  resultTitle.textContent = title;
  const buttons = places.map(place => {
    const button = document.createElement("button");
    button.textContent = place.name;
    button.onclick = () => {
      if (choosingStart) startPoint = place;
      else endPoint = place;
      closePlace();
      selectedTrip(!choosingStart);
    };
    return button;
  });
  if (append) byId("results").append(...buttons);
  else byId("results").replaceChildren(...buttons);
}
byId("find").onclick = () => openPlace(false);
byId("manualStart").onclick = () => openPlace(true);
function openPlace(start) {
  if (start) {
    cancelLocation();
    byId("notice").textContent = "";
  }
  choosingStart = start;
  byId("useHere").hidden = !start;
  byId("searchTitle").textContent = start ? "Starting point" : "Final destination";
  input.value = "";
  suggestions(landmarks, "Popular places");
  renderSaved();
  if (search.showModal) search.showModal();
  else search.setAttribute("open", "");
  input.focus();
};
const localPlaces = [...landmarks];
for (const [key, names] of Object.entries(routes)) {
  names.forEach((name, i) => {
    if (!localPlaces.some(place => place.name === name)) {
      localPlaces.push({name, coords:platforms[key][i]});
    }
  });
}

let pendingSearch;
function cancelSearch() {
  clearTimeout(pendingSearch);
  lookup?.abort();
  lookup = null;
}

search.onclose = cancelSearch;
input.oninput = event => {
  if (event.isComposing) cancelSearch();
  else suggest();
};
input.oncompositionend = () => suggest();
byId("lookup").onsubmit = event => {
  event.preventDefault();
  input.blur();
  suggest(0);
};

function suggest(delay = 350) {
  cancelSearch();
  const query = input.value.trim();
  if (!query) return suggestions(landmarks, "Popular places");
  // Keep coordinates, including partially typed pairs, on the device.
  if (/^[0-9.,+ -]+$/.test(query)) {
    const parts = query.split(",").map(part => part.trim());
    if (parts.length !== 2 || !parts.every(part => part && Number.isFinite(Number(part)))) {
      return suggestions([], "Enter a street name or latitude, longitude.");
    }
    const coords = parts.map(Number);
    return nearLine(coords) ? suggestions([{name:query, coords}], "Select a place")
      : suggestions([], "Outside the KC Streetcar area.");
  }
  const normalize = text => text.toLowerCase().replace(/[^a-z0-9]/g, "");
  const term = normalize(query);
  const matches = localPlaces.filter(place => term && [place.name, place.address, ...(place.aliases || [])].some(value => value && normalize(value).includes(term)));
  matches.sort((a,b) => Number(normalize(b.name) === term) - Number(normalize(a.name) === term));
  suggestions(matches, matches.length ? "Select a place" :
    query.length < 2 ? "Keep typing…" : "Searching Kansas City…");
  if (query.length >= 2) pendingSearch = setTimeout(() => findNearby(query, matches), delay);
}

async function findNearby(query, matches) {
  const controller = new AbortController();
  lookup = controller;
  const timeout = setTimeout(() => controller.abort(), 9000);

  try {
    const params = new URLSearchParams({q:query,lat:"39.08",lon:"-94.58",limit:"8"});
    const response = await fetch("https://photon.komoot.io/api/?" + params, {
      signal:controller.signal, referrerPolicy:"no-referrer"
    });
    if (!response.ok) throw Error("Search unavailable");
    const data = await response.json();
    if (lookup !== controller) return;
    const places = data.features.map(({geometry,properties:p}) => {
      const [lon,lat] = geometry.coordinates;
      const street = [p.housenumber,p.street].filter(Boolean).join(" ");
      const name = [...new Set([p.name,street,p.city,p.state].filter(Boolean))].join(", ");
      return {name,coords:[lat,lon],address:street};
    }).filter(place => place.name && nearLine(place.coords));
    if (matches.length && !places.length) return;
    const combined = [...matches, ...places.filter(place => !matches.some(local => local.name === place.name))];
    if (matches.length) {
      suggestions(combined.slice(matches.length), "Select a place", true);
    } else suggestions(combined, combined.length ? "Select a place" : "No nearby matches. Try another address or choose on map.");
  } catch {
    if (lookup === controller) resultTitle.textContent = "Online search unavailable. Use a station or choose on map.";
  } finally {
    clearTimeout(timeout);
  }
}

chooseDirection("north", "Union Station", "River Market");
setInterval(renderTimes, 1000);

refreshLive();

// A fixed pair of public landmarks for comparing the interaction without GPS.
if (new URLSearchParams(location.search).get("trip")==="museum-umkc") {
  window.addEventListener("DOMContentLoaded",()=>{
    startPoint=landmarks.find(p=>p.name==="Nelson-Atkins Museum of Art");
    endPoint=landmarks.find(p=>p.name==="UMKC Conservatory");
    if (startPoint && endPoint) { selectedTrip(true); byId("viewRoute").click(); }
  });
}
