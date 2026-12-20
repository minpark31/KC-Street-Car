import sys
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    for width in (320,390):
        page=browser.new_page(viewport={'width':width,'height':844},has_touch=True,is_mobile=True)
        page.set_default_timeout(8000)
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(sys.argv[1],wait_until='domcontentloaded')
        for button,name in [('manualStart','Nelson-Atkins Museum of Art'),('find','UMKC Conservatory')]:
            page.tap('#'+button)
            page.get_by_role('button',name=name,exact=True).tap()
        assert page.is_visible('#viewRoute')
        assert page.inner_text('#stationPair')=='Art Museums → UMKC'
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        page.locator('.planner').screenshot(path=f'/tmp/planner{width}.png')
        page.tap('#reverse')
        assert '4949 Cherry' in page.inner_text('#manualStart')
        page.tap('#reverse')
        page.tap('#viewRoute')
        assert page.is_visible('#streetMap') and page.evaluate('watchId===null')
        assert page.input_value('#mapExit')=='UMKC'
        assert not errors,errors
        print(width,'PASS',flush=True)
