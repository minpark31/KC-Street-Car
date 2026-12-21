// One trip identity for predictions, vehicles, guidance and reminders.
let tripGuide=null, currentPick=null, planKey="", planVersion=0;
let directMinutes=null, walkReady=false, estimatePending=false;
const margin=3;
const el=id=>document.getElementById(id);
const savedKey="kc-favorites";
function readLocal(key, fallback) {
  try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
}
function saveLocal(key,value) {
  try { localStorage.setItem(key,value); return true; } catch { return false; }
}
function put(id,value) {
  const node=el(id);
  if (node.textContent!==value) node.textContent=value;
  node.hidden=!value;
}
function numberOf(row) {
  return /^\d{1,5}$/.test(row?.number) ? "#"+row.number : "";
}
function matchedCar(t,cars) {
  if (!t) return;
  const matches=cars.filter(c=>c.direction===t.direction && (!t.day || !c.day || t.day===c.day)
    && (!t.vehicle || !c.vehicle || t.vehicle===c.vehicle)
    && (t.trip && c.trip ? c.trip===t.trip : !!t.vehicle && c.vehicle===t.vehicle));
  return matches.length===1?matches[0]:null;
}
function locationOf(car) {
  if (!car) return "";
  const dir=car.direction?"south":"north";
  const d=platforms[dir].map(p=>distance([car.lat,car.lon],p));
  const gap=Math.min(...d);
  return gap>950?"":(gap<35?"At ":"Near ")+routes[dir][d.indexOf(gap)];
}
function flight(t,now,cars) {
  const car=matchedCar(t,cars);
  return {...t,car,num:numberOf(car)||numberOf(t),where:locationOf(car),
    mins:Math.ceil((t.depart-now)/60)};
}
function boardTime(stamp) {
  return new Date(stamp*1000).toLocaleTimeString("en-US",{timeZone:"America/Chicago",hour:"numeric",minute:"2-digit"});
}
function candidates(trips,now,walk,planned) {
  const valid=trips.filter(t=>t.arrive>=t.depart);
  return planned?valid.find(t=>t.depart-now>=(walk+margin)*60):valid[0];
}
function labelCars(active) {
  if (!streetMap || mapView.hidden) return;
  let changed=false;
  for (const {marker,car} of markers.values()) {
    const node=marker.getElement();
    if (!node || !car) continue;
    const chosen=!!active && car.id===active.id && car.direction===active.direction && car.trip===active.trip;
    const num=numberOf(car);
    const label=[num,car.direction?"Southbound":"Northbound",locationOf(car),chosen?"Selected":""].filter(Boolean).join(" · ");
    const visible=chosen || streetMap.getZoom()>=14;
    if (node.title===label && node.dataset.visible===String(visible)) continue;
    changed=true;
    node.title=label;
    node.dataset.visible=visible;
    node.classList.toggle("picked",chosen);
    node.setAttribute("aria-label",label);
    const info=document.createElement("span");
    info.textContent=label;
    marker.setPopupContent(info);
    node.querySelector(".carNum")?.remove();
    if (num && visible) {
      const badge=document.createElement("span");
      badge.className="carNum";
      badge.textContent=num;
      node.append(badge);
    }
  }
  if (changed) queueLabels();
}
function smartDepartures(trips,now,origin,dest) {
  const cars=live.cars.filter(c=>Math.abs(now-c.updated)<=90);
  const g=tripGuide;
  const approach=g?.stage==="approach";
  const planned=!!startPoint || approach;
  const walk=approach && g.here ? (g.nearBoard?0:g.minutesLeft??walkMinutes(distance(g.here,boarding))) : firstWalk;
  const chosen=candidates(trips,now,walk,planned && !g?.nearBoard);
  const main=chosen||trips[0];
  const active=main && flight(main,now,cars);
  const ok=!!chosen && !walkOnly;
  const pick=ok?active:null;
  currentPick=pick;
  if (approach && g.nearBoard && pick) g.waitingFor=pick;
  const rec=ok && planned;
  const number=active?.num || "";
  const caption=active?[number,active.where||"Location unavailable"].filter(Boolean).join(" · "):"";
  const spare=t=>Math.floor((t.depart-now)/60)-walk;
  const condition=t=>!planned?"":spare(t)<0?"Too soon":spare(t)<margin?"Tight":"Later";
  put("serviceTitle",rec?"Recommended from":"Next departure at");
  put("then",active?[rec?"✓ Recommended":condition(main),caption].filter(Boolean).join("\n"):"No live predictions");
  el("then").classList.toggle("recommended",rec);
  let advice="";
  if (rec && g?.nearBoard) advice="At station · Arrive ~"+boardTime(pick.arrive+lastWalk*60);
  else if (rec) {
    const leave=Math.max(0,spare(pick)-margin);
    advice=(leave?"Leave in "+leave+" min":"Leave now")+" · Arrive ~"+boardTime(pick.arrive+lastWalk*60)+
      "\n"+walk+" min walk · 3 min buffer"+(walkReady?"":" · Estimated");
  } else if (planned && trips.length) advice="No confirmed ride with a 3 min buffer.";
  put("advice",advice);
  const others=trips.filter(t=>t!==main).slice(0,2).map(t=>{
    const a=flight(t,now,cars);
    return [a.mins+" min",a.num,a.where||"Location unavailable",condition(a)];
  });
  const list=el("otherCars"), signature=JSON.stringify(others);
  if (list.dataset.key!==signature) {
    list.dataset.key=signature;
    list.replaceChildren(...others.map(values=>{
      const row=document.createElement("div");
      for (const value of values) {
        const span=document.createElement("span"); span.textContent=value; row.append(span);
      }
      return row;
    }));
  }
  const riding=g?.stage==="ride";
  const vehicle=riding?matchedCar(g.ride,cars):pick?.car;
  labelCars(g?.stage==="final"?null:vehicle);
  let mapText=pick?[pick.num,rec?"Recommended":"Next",pick.where,pick.mins+" min"].filter(Boolean).join(" · "):planned && trips.length?"Tight or too soon · Check departures":"";
  if (riding) mapText=[g.ride?.num,"On board",locationOf(vehicle),g.remaining].filter(Boolean).join(" · ");
  if (g?.stage==="final" || walkOnly) mapText="";
  put("mapCar",mapText);
  if (approach && g.nearBoard && pick && g.here && Date.now()-g.updated<30000 &&
      !g.approachPlayed && pick.depart-now<=120 && pick.depart>now && el("approachMode").value==="on") {
    g.approachPlayed=true;
    notifyRider((pick.num||"Streetcar")+" approaching "+from.value+".",direction);
  }
  const total=pick?Math.ceil((pick.arrive-now)/60)+lastWalk:null;
  put("comparison",directMinutes!=null && !walkOnly?
    "Walk "+directMinutes+" min"+(total!=null?" · Streetcar "+total+" min"+(total>directMinutes?" · Walk saves "+(total-directMinutes)+" min":""):""):
    estimatePending?"Checking walking routes…":"");
  updateReminder(!g && rec && walkReady && spare(pick)>margin?{trip:pick.trip,day:pick.day,origin,dest,walk,depart:pick.depart}:null);
  return walkOnly?null:chosen;
}

const footCache=new Map();
let nextFoot=0;
function footRoute(a,b) {
  const pair=[a,b].map(([lat,lon])=>lon.toFixed(5)+","+lat.toFixed(5)).join(";");
  if (!footCache.has(pair)) {
    const delay=Math.max(0,nextFoot-Date.now());
    nextFoot=Date.now()+delay+1100;
    const pending=new Promise(resolve=>setTimeout(resolve,delay)).then(async()=>{
      const response=await fetch("https://routing.openstreetmap.de/routed-foot/route/v1/driving/"+pair+
        "?geometries=geojson&overview=full",{signal:AbortSignal.timeout(10000),referrerPolicy:"no-referrer"});
      const data=await response.json();
      if (!response.ok || !Number.isFinite(data.routes?.[0]?.distance) || data.waypoints.some(p=>p.distance>75)) throw Error();
      return data.routes[0];
    });
    footCache.set(pair,pending);
    pending.catch(()=>footCache.delete(pair));
    if (footCache.size>32) footCache.delete(footCache.keys().next().value);
  }
  return footCache.get(pair);
}
function syncPlan() {
  renderSaved();
  const key=JSON.stringify([startPoint?.coords,endPoint?.coords,direction,from.value,to.value,walkOnly]);
  if (planKey===key) return;
  planKey=key;
  const version=++planVersion;
  directMinutes=null;
  walkReady=!startPoint;
  estimatePending=false;
  if (!startPoint || !endPoint) return;
  const a=startPoint.coords,b=endPoint.coords,points=platforms[direction];
  const legs=walkOnly?[[a,b,"last"]]:[[a,points[from.selectedIndex],"first"],[points[routes[direction].indexOf(to.value)],b,"last"],[a,b,"direct"]];
  estimatePending=true;
  Promise.allSettled(legs.map(async([p,q,type])=>{
    const meters=distance(p,q)<=10?0:(await footRoute(p,q)).distance;
    if (version!==planVersion) return;
    const mins=walkMinutes(meters);
    if (type==="first") { firstWalk=mins; firstMeters=meters; walkReady=true; }
    if (type==="last") { lastWalk=mins; lastMeters=meters; }
    if (type==="direct") directMinutes=mins;
    showWalks(); renderTimes();
  })).then(()=>{ if(version===planVersion){estimatePending=false;renderTimes();} });
}

let saved=[];
try { saved=JSON.parse(readLocal(savedKey,"[]")).filter(p=>p.name && Array.isArray(p.coords)).slice(0,12); } catch {}
function renderSaved() {
  const button=el("savePlace");
  button.hidden=!endPoint;
  const match=p=>String(p.coords)===String(endPoint?.coords);
  button.textContent=saved.some(match)?"★ Remove favorite":"☆ Save destination";
  button.onclick=()=>{
    const list=saved.some(match)?saved.filter(p=>!match(p)):[endPoint,...saved].slice(0,12);
    if (!saveLocal(savedKey,JSON.stringify(list))) return put("notice","Device storage unavailable.");
    saved=list;
    renderSaved();
  };
  for(const id of ["favorites","savedSearch"]) el(id).replaceChildren(...saved.map(place=>{
    const chip=document.createElement("button");
    chip.textContent="★ "+place.name;
    chip.onclick=()=>{
      const start=id==="savedSearch" && choosingStart;
      if (id==="savedSearch") closePlace();
      if (start) startPoint=place; else endPoint=place;
      selectedTrip(!start);
    };
    return chip;
  }));
}
