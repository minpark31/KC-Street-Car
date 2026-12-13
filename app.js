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
let deadline;

function populate(select, names, preferred) {
  select.replaceChildren(...names.map(name => new Option(name, name)));
  if (names.includes(preferred)) select.value = preferred;
}

function renderTimes() {
  const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  const wait = Math.ceil(remaining / 60);
  byId("clock").textContent = wait;
  byId("then").textContent = "Then " + (wait + 7) + " min   •   " + (wait + 15) + " min";
  // Fictional two-minute segments. Destination choices start one stop ahead.
  const ride = walkOnly ? 0 : 2 * (to.selectedIndex + 1);
  // Skip cars that leave before the boarding walk finishes.
  let boarding = wait;
  if (firstWalk * 60 > remaining) boarding += 7;
  while (firstWalk * 60 > remaining + (boarding - wait) * 60) boarding += 8;
  const platformWait = walkOnly ? 0 : boarding - firstWalk;
  byId("wait").textContent = platformWait + " min";
  byId("ride").textContent = ride + " min";
  byId("total").textContent = firstWalk + platformWait + ride + lastWalk + " min";
}

function startTrip(destination) {
  const ahead = routes[direction].slice(from.selectedIndex + 1);
  populate(to, ahead, destination);
  byId("station").value = from.value;
  // A one-shot simulation, independent of any timetable.
  const sampleSeconds = 180 + (from.selectedIndex * 37 + (direction === "south" ? 60 : 0)) % 240;
  deadline = Date.now() + sampleSeconds * 1000;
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
  [startPoint, endPoint] = [endPoint, startPoint];
  const next = direction === "north" ? "south" : "north";
  chooseDirection(next, oppositeStop(to.value), oppositeStop(from.value));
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
  const diagram = byId("diagram");
  diagram.replaceChildren();
  function shape(tag, attributes, text = "") {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    node.textContent = text;
    diagram.append(node);
  }
  // Keep north at the top, even for southbound trips.
  const y = i => 16 + 27 * (direction === "north" ? names.length - 1 - i : i);
  function line(start, end, stroke) {
    shape("line", {x1:16, x2:16, y1:y(start), y2:y(end), stroke, "stroke-width":4});
  }
  line(0, names.length - 1, "#d5deec");
  line(first, last, "#075bdc");
  byId("stopList").replaceChildren(...names.map((name, i) => {
    const active = i >= first && i <= last;
    const marker = walkOnly ? "" : i === first ? "Board" : i === last ? "Exit" : "";
    const color = active ? "#075bdc" : "#627088";
    shape("circle", {cx:16, cy:y(i), r:marker ? 7 : 4, stroke:color, fill:marker ? color : "white"});
    shape("text", {x:34, y:y(i)+5, fill:color, "font-weight":active ? 600 : 400}, name);
    if (marker) shape("text", {x:300, y:y(i)+5, fill:color, "text-anchor":"end"}, marker);
    const item = document.createElement("li");
    item.textContent = name + (marker ? " · " + marker : "");
    item.classList.toggle("selected", active);
    return item;
  }));
}

for (const [id, screen] of Object.entries(screens)) {
  byId(id).onclick = () => {
    if (screen === "map" || screen === "stops") drawRoute();
    for (const [button, view] of Object.entries(screens)) {
      byId("view-" + view).hidden = view !== screen;
      byId(button).removeAttribute("aria-current");
    }
    byId(id).setAttribute("aria-current", "page");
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
let walkOnly = false;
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

function showWalks() {
  const active = startPoint || endPoint;
  byId("walking").hidden = !active;
  byId("walkInfo").textContent = "Walking: " + (firstWalk + lastWalk) + " min · " + formatDistance(firstMeters + lastMeters) +
    " total. Straight-line estimate at 3 mph.";
  byId("locate").textContent = startPoint?.name === "Current location" ? "◎ Refresh location" : "◎ Use current location";
  byId("find").textContent = endPoint ? "Change destination" : "＋ Final destination";
  document.querySelector(".arrival").hidden = walkOnly;
  document.querySelector(".journey").hidden = walkOnly;
  byId("reverse").disabled = walkOnly;
  if (walkOnly) {
    byId("first").hidden = true;
    leg("last", "Direct walk", (startPoint?.name || from.value) + " → " +
      (endPoint?.name || to.value), lastMeters, lastWalk);
    return;
  }
  leg("first", "Walk to station", startPoint ? startPoint.name + " → " + from.value :
    "Set your starting location", firstMeters, firstWalk, startPoint ? null : "locate");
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

byId("locate").onclick = () => {
  const request = ++gpsRequest;
  const status = byId("notice");
  function failed() {
    if (request !== gpsRequest) return;
    byId("locate").disabled = false;
    status.textContent = "Location unavailable. Allow location in your browser or choose a From station manually.";
  }
  if (!navigator.geolocation) return failed();
  byId("locate").disabled = true;
  status.textContent = "Finding your location…";
  navigator.geolocation.getCurrentPosition(({coords}) => {
    if (request !== gpsRequest) return;
    byId("locate").disabled = false;
    const point = [coords.latitude, coords.longitude];
    if (!nearLine(point)) {
      status.textContent = "Outside the KC Streetcar area. Choose a From station manually.";
      return;
    }
    if (endPoint?.name === "Current location") endPoint = null;
    startPoint = {name: "Current location", coords: point};
    planWalks();
    if (coords.accuracy > 200) status.textContent += " Location accuracy is low. Check your station.";
  }, failed, {enableHighAccuracy:true, timeout:12000, maximumAge:30000});
};

const search = byId("search");
const input = byId("query");
const resultTitle = byId("resultTitle");
const landmarks = [
  { name:"Nelson-Atkins Museum of Art", coords:[39.0449664,-94.5809582] },
  { name:"T-Mobile Center", coords:[39.0973,-94.5803] },
  { name:"Crown Center", coords:[39.0823,-94.5821] },
  { name:"Kauffman Center for the Performing Arts", coords:[39.094,-94.5876] }
];
let lookup;

function suggestions(places, title) {
  resultTitle.textContent = title;
  byId("results").replaceChildren(...places.map(place => {
    const button = document.createElement("button");
    button.textContent = place.name;
    button.onclick = () => {
      endPoint = place;
      search.close();
      planWalks();
    };
    return button;
  }));
}
byId("find").onclick = () => {
  input.value = "";
  suggestions(landmarks, "Popular places");
  search.showModal();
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
    return nearLine(coords) ? suggestions([{name:query, coords}], "Choose destination")
      : suggestions([], "Outside the KC Streetcar area.");
  }
  const term = query.toLowerCase();
  const matches = localPlaces.filter(place => place.name.toLowerCase().includes(term));
  suggestions(matches, matches.length ? "Choose destination" :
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
      return {name,coords:[lat,lon]};
    }).filter(place => place.name && nearLine(place.coords));
    const combined = [...matches, ...places.filter(place => !matches.some(local => local.name === place.name))];
    suggestions(combined, combined.length ? "Choose destination" : "No nearby matches. Try another address.");
  } catch {
    if (lookup === controller) suggestions(matches, "Online search unavailable. Try a station or coordinates.");
  } finally {
    clearTimeout(timeout);
  }
}

chooseDirection("north", "Union Station", "River Market");
setInterval(renderTimes, 1000);
