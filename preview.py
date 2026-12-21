"""Local comparison only. Relay the published beta's public JSON without credentials."""
import server

def public_feed():
    try:
        with server.urlopen("https://kc-streetcar-beta.onrender.com/api/live",timeout=12) as r:
            data=server.json.load(r)
        return server.json.dumps({k:data[k] for k in ("now","cars","trips")}).encode()
    except (OSError,ValueError,KeyError):
        return server.json.dumps(dict(now=server.time.time(),cars=[],trips=[])).encode()

if __name__ == '__main__':
    server.snapshot=public_feed
    server.threading.Thread(target=server.push.run,args=(public_feed,),daemon=True).start()
    server.ThreadingHTTPServer(('0.0.0.0',3000),server.Handler).serve_forever()
