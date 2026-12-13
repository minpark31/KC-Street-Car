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
  const minutes = Math.floor(remaining / 60);
  const seconds = remaining % 60;
  const padded = n => String(n).padStart(2, "0");
  byId("clock").textContent = padded(minutes) + ":" + padded(seconds);
  const wait = Math.ceil(remaining / 60);
  // Fictional two-minute segments. Destination choices start one stop ahead.
  const ride = 2 * (to.selectedIndex + 1);
  byId("wait").textContent = wait + " min";
  byId("ride").textContent = ride + " min";
  byId("total").textContent = wait + ride + " min";
}

function startTrip(destination) {
  const ahead = routes[direction].slice(from.selectedIndex + 1);
  populate(to, ahead, destination);
  byId("station").textContent = from.value;
  // A one-shot simulation, independent of any timetable.
  const sampleSeconds = 180 + (from.selectedIndex * 37 + (direction === "south" ? 60 : 0)) % 240;
  deadline = Date.now() + sampleSeconds * 1000;
  renderTimes();
}

function chooseDirection(next, origin, destination) {
  direction = next;
  for (const key of Object.keys(routes)) {
    byId(key).setAttribute("aria-pressed", String(key === next));
  }
  populate(from, routes[next].slice(0, -1), origin);
  startTrip(destination);
}

function oppositeStop(name) {
  if (name === "City Market") return "Delaware";
  if (name === "Delaware") return "City Market";
  return name;
}

for (const key of Object.keys(routes)) {
  byId(key).onclick = () => {
    if (direction !== key) chooseDirection(key, oppositeStop(to.value), oppositeStop(from.value));
  };
}
from.onchange = () => startTrip(to.value);
to.onchange = renderTimes;
chooseDirection("north", "Union Station", "River Market");
setInterval(renderTimes, 1000);
