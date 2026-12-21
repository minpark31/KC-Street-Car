self.addEventListener("push",event=>{
  const {depart,walk}=event.data.json();
  const left=Math.floor((depart-Date.now()/1000)/60);
  event.waitUntil(self.registration.showNotification("KC Streetcar",{
    body:left>walk?"Time to leave · "+walk+" min walk · Streetcar in about "+left+" min":"Timing changed. Check the next streetcar.",
    icon:"/icon-192.png",tag:"kc-departure"
  }));
});
self.addEventListener("notificationclick",event=>{
  event.notification.close();
  event.waitUntil(clients.openWindow("/"));
});
