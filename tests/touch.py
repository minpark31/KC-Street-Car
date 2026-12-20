from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 for width,height in [(320,640),(390,844),(430,932),(1024,768)]:
  t=b.new_page(viewport={'width':width,'height':height},is_mobile=True,has_touch=True,reduced_motion='reduce' if width==320 else 'no-preference')
  t.set_default_timeout(5000)
  errors=[]
  t.on('pageerror',lambda e: errors.append(str(e)))
  t.route('**/api/live',lambda r:r.fulfill(json={'now':0,'trips':[],'cars':[]}))
  t.goto('http://localhost:3000',wait_until='domcontentloaded')
  t.tap('#map')
  t.wait_for_timeout(450)
  def check(n):
   t.wait_for_timeout(610)
   assert t.get_attribute('#sheet','data-level')==str(n),(width,n,t.get_attribute('#sheet','data-level'))
   assert t.evaluate('document.documentElement.scrollWidth<=innerWidth')
   assert not errors,errors
  check(1)
  original=t.locator('#expand').bounding_box()['y']
  t.tap('#expand')
  check(1)
  session=t.context.new_cdp_session(t)
  def swipe(dy):
   a=t.locator('#expand').bounding_box()
   for i in range(11):
    session.send('Input.dispatchTouchEvent',{'type':'touchStart' if i==0 else 'touchMove','touchPoints':[{'x':a['x']+90,'y':a['y']+25+dy*i/10}]})
    t.wait_for_timeout(32)
    top=t.locator('#expand').bounding_box()['y']
    assert top>=original-1
    if i==4 and dy==260: assert abs(top-original-104)<3
   session.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
  swipe(260)
  check(0)
  y=t.locator('#expand').bounding_box()['y']
  assert abs(height-y-(80 if width<760 else 44))<2,(width,y)
  if width<760:
   t.touchscreen.tap(width-60,y+22)
   check(1)
   swipe(260)
   check(0)
  swipe(-min(500,height*.75))
  check(1)
  assert abs(t.locator('#expand').bounding_box()['y']-original)<1
  swipe(-90)
  check(1)
  assert abs(t.locator('#expand').bounding_box()['y']-original)<1
  print(width,'PASS',flush=True)
  t.close()
