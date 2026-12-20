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
  t.tap('#expand')
  check(2)
  t.tap('#expand')
  check(0)
  t.tap('#expand')
  check(1)
  session=t.context.new_cdp_session(t)
  def swipe(dy):
   a=t.locator('#expand').bounding_box()
   for i in range(11):
    session.send('Input.dispatchTouchEvent',{'type':'touchStart' if i==0 else 'touchMove','touchPoints':[{'x':a['x']+90,'y':a['y']+25+dy*i/10}]})
    t.wait_for_timeout(16)
   session.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
  swipe(190)
  assert not t.is_visible('#sheet')
  t.tap('#fullToggle')
  check(1)
  t.locator('#expand').press('ArrowDown')
  check(0)
  swipe(-min(500,height*.65))
  check(2)
  t.locator('#expand').press('ArrowDown')
  check(1)
  print(width,'PASS',flush=True)
  t.close()
