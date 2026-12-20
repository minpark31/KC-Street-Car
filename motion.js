// Drag only the summary. Map gestures and scrolling the itinerary stay native.
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const panel = document.getElementById("sheet");
const grip = document.getElementById("expand");
const mapView = document.getElementById("view-map");
const wide = matchMedia("(min-width:760px)");
let level = 1, visibleHeight = 0, drag, springFrame, ignoreTap = false;

function heights() {
  const h = mapView.clientHeight;
  const max = Math.min(h - (wide.matches ? 38 : 76), 715);
  return [Math.min(102,max*.4),Math.min(392,max*.78,h*.51),max];
}

function placeSheet(height) {
  visibleHeight = height;
  panel.style.setProperty("--visible",height+"px");
  mapView.style.setProperty("--cover",wide.matches ? "0px" : height+"px");
}

function settle(next, speed=0, instant=false) {
  cancelAnimationFrame(springFrame);
  level = Math.max(0,Math.min(2,next));
  const goal = heights()[level];
  panel.dataset.level = level;
  grip.setAttribute("aria-expanded",String(level===2));
  grip.setAttribute("aria-label",["Show trip","Show details","Collapse details"][level]);
  grip.setAttribute("aria-labelledby","mapTime departure expand");
  byId("steps").hidden = level!==2;
  byId("sheetBody").inert = !level;
  byId("sheetBody").scrollTop = 0;
  function finish() {
    placeSheet(goal);
    if (!streetMap || mapView.hidden || !tripBounds || level===2) return;
    if (follow && userDot && streetMap.hasLayer(userDot)) centerGPS(userDot.getLatLng(),streetMap.getZoom());
    else if (!instant && !follow) byId("fit").click();
  }
  if (instant || reduced.matches || !visibleHeight) return finish();
  // Damped spring, integrated in short steps even after dropped frames.
  let last=performance.now(), v=Math.max(-2000,Math.min(2000,1000*speed));
  function tick(now) {
    let dt=Math.min(.04,(now-last)/1000), x=visibleHeight;
    last=now;
    while(dt>0) {
      const h=Math.min(.008,dt);
      v+=(440*(goal-x)-38*v)*h;
      x+=v*h;
      dt-=h;
    }
    if (reduced.matches || (Math.abs(x-goal)<.4 && Math.abs(v)<8)) return finish();
    placeSheet(x);
    springFrame=requestAnimationFrame(tick);
  }
  springFrame=requestAnimationFrame(tick);
}

grip.onpointerdown=e=>{
  if (!e.isPrimary || e.button!==0) return;
  cancelAnimationFrame(springFrame);
  ignoreTap=false;
  grip.setPointerCapture(e.pointerId);
  drag={id:e.pointerId,y:e.clientY,last:e.clientY,t:e.timeStamp,h:visibleHeight,v:0};
};
grip.onpointermove=e=>{
  if (drag?.id!==e.pointerId) return;
  const dy=drag.y-e.clientY;
  if (Math.abs(dy)<5 && !ignoreTap) return;
  ignoreTap=true;
  const [min,,max]=heights();
  const raw=drag.h+dy;
  placeSheet(Math.min(max,Math.max(min,raw)));
  const dt=e.timeStamp-drag.t;
  if (dt>0) drag.v=.6*(drag.last-e.clientY)/dt+.4*drag.v;
  drag.t=e.timeStamp;
  drag.last=e.clientY;
};
grip.onpointerup=grip.onpointercancel=grip.onlostpointercapture=e=>{
  if (drag?.id!==e.pointerId) return;
  const v=e.timeStamp-drag.t>90?0:drag.v;
  drag=null;
  const stops=heights(), projected=visibleHeight+v*145;
  const nearest=stops.reduce((a,x,i)=>Math.abs(x-projected)<Math.abs(stops[a]-projected)?i:a,0);
  settle(ignoreTap && e.type==="pointerup"?nearest:level,v);
};
grip.onclick=e=>{
  if (ignoreTap && e.detail) { ignoreTap=false; return; }
  settle((level+1)%3);
};
grip.onkeydown=e=>{
  if (["ArrowUp","ArrowDown","Escape"].includes(e.key)) {
    e.preventDefault();
    settle(e.key==="ArrowUp"?level+1:level-1);
  }
};
new ResizeObserver(()=>{
  if (!mapView.hidden && !drag) settle(level,0,true);
}).observe(mapView);

function centerGPS(point,zoom) {
  const delta=wide.matches ? [-170,0] : [0,(visibleHeight-65)/2];
  const center=streetMap.unproject(streetMap.project(point,zoom).add(delta),zoom);
  streetMap.setView(center,zoom,{animate:!reduced.matches,duration:.32});
}

function reveal(el) {
  if (!reduced.matches && el.animate) el.animate([
    {opacity:.4,transform:"translateY(9px)"},{opacity:1,transform:"translateY(0)"}
  ],{duration:235,easing:"cubic-bezier(.2,.75,.25,1)"});
}
