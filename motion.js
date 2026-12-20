// Keep the map canvas fixed while the sheet slides over it.
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const panel = document.getElementById("sheet");
const grip = document.getElementById("expand");
const mapView = document.getElementById("view-map");
const wide = matchMedia("(min-width:760px)");
const tabs = document.querySelector("nav");
let level=1, visibleHeight=0, drag, springFrame, fullMap=false, pickingPin=false, mapTap;
let resting=392, bottom=0, travel=392, progress=1;

function measureSheet() {
  bottom=wide.matches?16:tabs.offsetHeight;
  resting=Math.min(392, (mapView.clientHeight-bottom)*.51);
  // Tab padding already includes the iOS home indicator inset.
  const clearance=wide.matches?0:Math.max(36,parseFloat(getComputedStyle(tabs).paddingBottom));
  travel=resting+bottom-44-clearance;
  panel.style.setProperty("--rest",resting+"px");
  panel.style.setProperty("--base",bottom+"px");
}

function placeSheet(p) {
  progress=Math.max(0,Math.min(1,p));
  const shift=(1-progress)*travel;
  visibleHeight=resting+bottom-shift;
  panel.style.transform="translate3d(0,"+shift+"px,0)";
  mapView.style.setProperty("--cover",wide.matches?"0px":visibleHeight+"px");
  panel.style.setProperty("--summary",Math.min(1,progress*5));
  mapView.style.setProperty("--chrome",Math.max(0,(progress-.5)*2));
  tabs.style.transform="translateY("+Math.min(shift,tabs.offsetHeight)+"px)";
}

function settle(next, speed=0, instant=false) {
  cancelAnimationFrame(springFrame);
  measureSheet();
  level=next?1:0;
  panel.dataset.level=level;
  grip.setAttribute("aria-expanded",String(!!level));
  grip.setAttribute("aria-label",level?"Drag down for full map":"Tap or drag up to restore trip");
  byId("sheetBody").inert=!level;
  if (!level) byId("sheetBody").scrollTop=0;
  function finish() {
    placeSheet(level);
    if (streetMap) queueLabels();
    if (follow && userDot && streetMap?.hasLayer(userDot)) centerGPS(userDot.getLatLng(),streetMap.getZoom());
  }
  if (instant || reduced.matches || progress===level) return finish();
  let last=performance.now(), v=Math.max(-6,Math.min(6,speed*1000/travel));
  function tick(now) {
    let dt=Math.min(.04,(now-last)/1000), x=progress;
    last=now;
    while(dt>0){
      const h=Math.min(.008,dt);
      v+=(560*(level-x)-46*v)*h;
      x+=v*h;
      dt-=h;
    }
    if (reduced.matches || Math.abs(x-level)<.001 || (level?x>=1:x<=0)) return finish();
    placeSheet(x);
    springFrame=requestAnimationFrame(tick);
  }
  springFrame=requestAnimationFrame(tick);
}

let moved=false;
grip.onpointerdown=e=>{
  if (!e.isPrimary || e.button!==0) return;
  clearTimeout(mapTap);
  cancelAnimationFrame(springFrame);
  moved=false;
  grip.setPointerCapture(e.pointerId);
  drag={id:e.pointerId,y:e.clientY,last:e.clientY,t:e.timeStamp,p:progress,v:0};
};
grip.onpointermove=e=>{
  if (drag?.id!==e.pointerId) return;
  const dy=drag.y-e.clientY;
  if (Math.abs(dy)>6) moved=true;
  placeSheet(drag.p+dy/travel);
  const dt=e.timeStamp-drag.t;
  if(dt>0) drag.v=.65*(drag.last-e.clientY)/dt+.35*drag.v;
  drag.t=e.timeStamp;
  drag.last=e.clientY;
};
grip.onpointerup=grip.onpointercancel=grip.onlostpointercapture=e=>{
  if (drag?.id!==e.pointerId) return;
  const v=e.timeStamp-drag.t>90?0:drag.v;
  const changed=Math.abs(e.clientY-drag.y)>8 && e.type==="pointerup";
  drag=null;
  const close=changed ? progress+v*155/travel<.5 : fullMap;
  setFullMap(close,v,true);
};
grip.onclick=e=>{
  if (!e.detail) setFullMap(!fullMap);
  else if (fullMap && !moved) setFullMap(false);
};
grip.onkeydown=e=>{
  if (["ArrowUp","ArrowDown"].includes(e.key)) {
    e.preventDefault();
    setFullMap(e.key==="ArrowDown");
  }
};
new ResizeObserver(()=>{
  if (!mapView.hidden && !drag) settle(level,0,true);
}).observe(mapView);
function centerGPS(point,zoom) {
  const delta=fullMap ? [0,0] : wide.matches ? [-170,0] : [0,(visibleHeight-65)/2];
  const center=streetMap.unproject(streetMap.project(point,zoom).add(delta),zoom);
  streetMap.setView(center,zoom,{animate:!reduced.matches,duration:.32});
}

function reveal(el) {
  if (!reduced.matches && el.animate) el.animate([
    {opacity:.4,transform:"translateY(9px)"},{opacity:1,transform:"translateY(0)"}
  ],{duration:235,easing:"cubic-bezier(.2,.75,.25,1)"});
}

function setFullMap(on,speed=0,release=false) {
  clearTimeout(mapTap);
  if (fullMap===on && !release) return;
  fullMap=on;
  mapView.classList.toggle("immersive",on);
  byId("fullToggle").setAttribute("aria-pressed",String(on));
  byId("fullToggle").querySelector("path").setAttribute("d",on
    ? "M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5"
    : "M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5");
  settle(on?0:1,speed);
}
function installMapToggle() {
  const toggle=()=>setFullMap(!fullMap);
  byId("fullToggle").onclick=toggle;
  document.addEventListener("keydown",e=>{
    if (fullMap && e.key==="Escape") setFullMap(false);
  });
  let heldUntil=0;
  const drop=({latlng})=>selectPin([latlng.lat,latlng.lng],"Dropped pin");
  streetMap.on("contextmenu",e=>{
    clearTimeout(mapTap);
    heldUntil=performance.now()+500;
    drop(e);
  });
  streetMap.on("dblclick dragstart zoomstart popupopen",()=>clearTimeout(mapTap));
  streetMap.on("click",e=>{
    if (performance.now()<heldUntil || e.originalEvent.target.closest(".leaflet-interactive,.leaflet-popup,.leaflet-control")) return;
    if (pickingPin) return drop(e);
    // Let Leaflet claim double taps for zoom before toggling.
    clearTimeout(mapTap);
    if (fullMap) mapTap=setTimeout(()=>setFullMap(false),300);
  });
}
