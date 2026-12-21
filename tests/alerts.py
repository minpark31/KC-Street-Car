import sys
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    t=b.new_page(viewport={'width':390,'height':844},has_touch=True,is_mobile=True)
    t.set_default_timeout(6000)
    t.add_init_script("""window.played=[];
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args){
      if(this.buffer)played.push(Math.round(this.buffer.duration*10));
      return start.apply(this,args)
    };
    navigator.geolocation.watchPosition=ok=>{window.fix=ok;return 1};
    navigator.geolocation.clearWatch=()=>{}""")
    t.route('**/api/live',lambda r:r.fulfill(json={'now':0,'trips':[],'cars':[]}))
    t.route('**/routed-foot/**',lambda r:r.abort())
    errors=[]
    t.on('pageerror',lambda e:errors.append(str(e)))
    def ride(muted):
        t.goto(sys.argv[1]+'/?trip=museum-umkc',wait_until='domcontentloaded')
        t.tap('#navigate')
        t.tap('#phase')
        for n,pos in enumerate(['platforms[direction][tripGuide.last-1]','exitStop']):
            for _ in range(2):
                t.evaluate('''()=>{lastSample=-Infinity; const [latitude,longitude]='''+pos+''';
                fix({coords:{latitude,longitude,speed:5,accuracy:6},timestamp:Date.now()})}''')
            if not muted:
                t.wait_for_function('played.length>='+str(n+1))
        t.wait_for_timeout(350)
        print(t.inner_text('#stopAlert'), t.evaluate('played'),errors,flush=True)
        assert 'Exit here' in t.inner_text('#stopAlert')
        assert t.evaluate('played')==([] if muted else [24,19])
        assert not errors
    ride(False)
    t.tap('#more')
    for cue in ['prepare','exit']:
        t.tap('[data-cue='+cue+']')
        t.wait_for_function('currentSound!==null')
        t.wait_for_function('currentSound===null')
    t.select_option('#alertMode','off')
    ride(True)
