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
  const ride = 2 * (to.selectedIndex + 1);
  byId("wait").textContent = wait + " min";
  byId("ride").textContent = ride + " min";
  byId("total").textContent = wait + ride + " min";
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

const dialog = document.querySelector("dialog");
const list = dialog.querySelector("ol");
byId("stops").onclick = () => {
  byId("title").textContent = direction === "north" ? "Northbound stops" : "Southbound stops";
  list.replaceChildren(...routes[direction].map(name => {
    const item = document.createElement("li");
    item.textContent = name;
    return item;
  }));
  list.hidden = false;
  byId("about").hidden = true;
  dialog.showModal();
};
byId("more").onclick = () => {
  byId("title").textContent = "About this demo";
  list.hidden = true;
  byId("about").hidden = false;
  dialog.showModal();
};

chooseDirection("north", "Union Station", "River Market");
setInterval(renderTimes, 1000);
