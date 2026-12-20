import sys
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox'])
    page = browser.new_page(viewport={'width':390,'height':844}, is_mobile=True, has_touch=True)
    page.set_default_timeout(10000)
    page.goto(sys.argv[1], wait_until='domcontentloaded')
    page.evaluate('navigator.geolocation.getCurrentPosition = ok => window.gps = ok')
    page.tap("summary")
    page.select_option("#origin","Westport")
    page.tap('#find')
    page.get_by_role('button', name='UMKC Conservatory', exact=True).tap()
    page.wait_for_function('!!window.gps')
    for phase in ['pending','outside']:
        if phase == 'outside':
            page.evaluate('window.gps({coords:{latitude:40,longitude:-90}})')
            assert 'Outside' in page.inner_text('#notice')
        assert page.input_value('#destination') == 'UMKC'
        assert 'Westport' in page.inner_text('#stationPreview')
        assert page.evaluate('lastMeters > 0 && lastWalk > 0')
        print(phase, page.inner_text('#last'), flush=True)
    page.tap('#manualStart')
    page.fill('#query','39.0529,-94.5893')
    page.tap('#results button')
    page.tap("#viewRoute")
    assert page.is_visible('#view-map') and page.input_value('#mapExit') == 'UMKC'
    page.tap('#planner')
    assert page.is_hidden('#stationPreview')
    print('PASS')
