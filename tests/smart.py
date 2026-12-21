import sys
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    t=b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
    t.set_default_timeout(8000)
    errors=[]
    t.on('pageerror',lambda e:errors.append(str(e)))
    t.add_init_script("""navigator.geolocation.watchPosition=ok=>{window.fix=ok;return 77};
        navigator.geolocation.clearWatch=()=>{};""")
    t.route('**/api/live',lambda r:r.abort())
    t.route('**/routed-foot/**',lambda r:r.fulfill(json={'waypoints':[], 'routes':[{'distance':560,'geometry':{'coordinates':[[-94.58,39.05],[-94.59,39.04]]}}]}))
    t.goto(sys.argv[1],wait_until='domcontentloaded')
    for btn,name in [('manualStart','Nelson-Atkins Museum of Art'),('find','UMKC Conservatory')]:
        t.tap('#'+btn)
        t.get_by_role('button',name=name,exact=True).tap()
    t.wait_for_function('!estimatePending')
    t.evaluate("""()=>{
      const now=Date.now()/1000;
      live.trips=[4,14,25].map((m,i)=>({direction:1,updated:now,trip:'trip'+i,vehicle:String(804+i),stops:{1628:[0,now+m*60],1630:[now+m*60+420,0]}}));
      live.cars=live.trips.map((t,i)=>({...t,number:t.vehicle,id:t.vehicle,lat:platforms.south[13-i][0],lon:platforms.south[13-i][1]})).reverse();
      renderTimes()
    }""")
    print(t.inner_text('.arrival'),errors,flush=True)
    assert '#805' in t.inner_text('#then')
    assert 'saves' in t.inner_text('#comparison')
    assert t.is_visible('#remind')
    t.tap('#savePlace')
    t.locator('.arrival').screenshot(path='/tmp/kc-arrival.png')
    t.tap('#viewRoute')
    t.wait_for_selector('.picked .carNum')
    assert t.inner_text('.picked .carNum')=='#805'
    t.wait_for_timeout(500)
    t.screenshot(path='/tmp/kc-map.png')
    t.tap('#navigate')
    t.evaluate("""()=>{
      live.trips[0].stops[1628][1]=Date.now()/1000+118;
      const [latitude,longitude]=boarding;
      fix({coords:{latitude,longitude,accuracy:5,speed:0},timestamp:Date.now()});
    }""")
    t.wait_for_function('currentSound && currentSound.buffer.duration>6')
    assert 'approaching' in t.inner_text('#stopAlert')
    t.evaluate('live.cars.forEach(c=>c.updated-=200);renderTimes()')
    assert not t.locator('.live-tram').count()
    t.reload(wait_until='domcontentloaded')
    assert 'UMKC' in t.inner_text('#favorites')
    assert not errors,errors
    print('PASS')
