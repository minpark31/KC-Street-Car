from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 t=b.new_page(viewport={'width':390,'height':844},device_scale_factor=2,is_mobile=True,has_touch=True)
 errors=[]
 t.on('pageerror',lambda e:errors.append(str(e)))
 t.add_init_script("navigator.geolocation.watchPosition=ok=>{window.fix=ok;return 12};navigator.geolocation.clearWatch=()=>{}")
 t.route('**/api/live',lambda r:r.fulfill(json={'now':0,'trips':[],'cars':[]}))
 t.route('**/routed-foot/**',lambda r:r.abort())
 t.goto('http://localhost:3000/?trip=museum-umkc',wait_until='domcontentloaded')
 t.tap('#navigate')
 def check(state):
  assert t.locator('.rider').get_attribute('data-state')==state,(state,errors)
  print(state,flush=True)
 def fix(pos,speed):
  t.evaluate("()=>{const [latitude,longitude]="+pos+";fix({coords:{latitude,longitude,speed:"+str(speed)+",heading:270,accuracy:6},timestamp:Date.now()});}")
 fix("startPoint.coords",1.3)
 check('walking')
 t.wait_for_timeout(850)
 t.screenshot(path='/workspace/rider.png')
 fix("boarding",0)
 check('waiting')
 t.tap('#phase')
 check('riding')
 fix('exitStop',0)
 t.tap('#phase')
 fix('[target[0],target[1]-.001]',1.1)
 check('walking')
 t.evaluate('lastSample=-Infinity')
 fix('target',0)
 check('arrived')
 t.tap('#planner')
 assert t.locator('.rider').count()==0
 assert not errors,errors
