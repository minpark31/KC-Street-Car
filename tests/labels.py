import sys
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 t=b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,permissions=['geolocation'],geolocation={'latitude':39.0529,'longitude':-94.5893,'accuracy':10})
 errors=[]
 t.on('pageerror',lambda e:errors.append(str(e)))
 t.set_default_timeout(6000)
 t.route('**/api/live',lambda r:r.fulfill(json={'now':0,'trips':[],'cars':[]}))
 t.goto(sys.argv[1],wait_until="domcontentloaded")
 t.evaluate("chooseDirection('south','Art Museums','UMKC')")
 t.tap('#map')
 def check():
  t.wait_for_timeout(950)
  names=t.locator('.station-name.shown').all_text_contents()
  print(names,flush=True)
  assert not errors,errors
  assert 'Board · Art Museums' in names and 'Exit · UMKC' in names
  assert t.evaluate("""()=>{
   const a=[...document.querySelectorAll('.station-name.shown,.live-tram')].map(e=>e.getBoundingClientRect())
   return a.every((r,i)=>a.slice(i+1).every(b=>r.right<=b.left||r.left>=b.right||r.top>=b.bottom||r.bottom<=b.top))
  }""")
  return names
 assert 'Plaza' in check()
 t.evaluate("""()=>{const [lat,lon]=boarding; showCars([{id:'a',updated:1,direction:1,lat,lon}])}""")
 check()
 t.tap('#fullToggle')
 check()
 t.evaluate('streetMap.setZoom(10,{animate:false}) && true')
 t.wait_for_timeout(600)
 assert not t.locator('.station-name.other.shown').count()
 assert not errors,errors
 print('PASS')
