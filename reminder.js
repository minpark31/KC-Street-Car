let offer=null;
let booking;
try { booking=JSON.parse(readLocal("departureAlert","null")); } catch {}
function updateReminder(next) {
  offer=next?.trip ? next:null;
  if (booking && booking.expires<Date.now()/1000) {
    booking=null;
    saveLocal("departureAlert","null");
    put("pushStatus","");
  }
  el("reminders").hidden=!booking && !offer && !el("pushStatus").textContent;
  el("remind").hidden=!booking && !offer;
  el("remind").textContent=booking?"Cancel reminder · "+booking.station:"Remind me when to leave";
}
async function sendBooking(data) {
  const res=await fetch("/api/reminder",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
  if (!res.ok) throw Error();
  return res.json();
}
el("remind").onclick=async()=>{
  const ride=offer;
  el("remind").disabled=true;
  try {
    if (booking) {
      await sendBooking({cancel:booking.token});
      booking=null;
      saveLocal("departureAlert","null");
      put("pushStatus","");
      return;
    }
    if (!ride) return;
    if (!("PushManager" in window && "Notification" in window && "serviceWorker" in navigator)) {
      return put("pushStatus","On iPhone, add to Home Screen and open there (iOS 16.4+).");
    }
    if (await Notification.requestPermission()!=="granted") return put("pushStatus","Allow notifications in device settings to use reminders.");
    await navigator.serviceWorker.register("/sw.js");
    const registration=await navigator.serviceWorker.ready;
    const {key}=await (await fetch("/api/push-key")).json();
    const bytes=Uint8Array.from(atob(key.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
    let sub=await registration.pushManager.getSubscription();
    if (sub && String(new Uint8Array(sub.options.applicationServerKey))!==String(bytes)) {
      await sub.unsubscribe();
      sub=null;
    }
    sub??=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes});
    if (!offer || offer.trip!==ride.trip || offer.origin!==ride.origin || offer.walk!==ride.walk) throw Error();
    const result=await sendBooking({...ride,subscription:sub.toJSON()});
    booking={token:result.token,station:from.value,expires:Math.min(result.expires,ride.depart)};
    saveLocal("departureAlert",JSON.stringify(booking));
    put("pushStatus","One reminder for this departure. Server restarts or sleep can interrupt delivery.");
  } catch {
    put("pushStatus",booking?"Could not cancel. Try again.":"Reminder unavailable. Check permissions and try again.");
  } finally {
    el("remind").disabled=false;
    updateReminder(offer);
  }
};
