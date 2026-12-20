import sys
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 t=b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,permissions=['geolocation'],geolocation={'latitude':39.0449664,'longitude':-94.5809582,'accuracy':10})
 t.set_default_timeout(8000)
 t.goto(sys.argv[1],wait_until='domcontentloaded')
 t.tap('#find')
 t.get_by_role('button',name='UMKC Conservatory',exact=True).tap()
 t.wait_for_function("!!startPoint")
 t.tap("#viewRoute")
 t.wait_for_selector('#mapBoard')
 assert t.input_value('#mapBoard')=='Art Museums'
 assert t.input_value('#mapExit')=='UMKC'
 t.wait_for_function("document.querySelector('#walkStatus').textContent.includes('From stop')",timeout=26000)
 print(t.inner_text('#walkStatus'),t.inner_text('#expand'))
 assert 'unavailable' not in t.inner_text('#walkStatus')
 t.wait_for_timeout(900)
 t.screenshot(path='/workspace/quick-trip.png')
 t.get_by_role('button',name='Start',exact=True).tap()
 t.wait_for_function("tripGuide && tripGuide.here")
 print('PASS')
