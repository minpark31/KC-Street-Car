"""Single-process Swiftly proxy and static app server."""
import getpass
import push
import json
import os
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.request import Request, urlopen

from google.transit.gtfs_realtime_pb2 import FeedMessage

ROOT = Path(__file__).resolve().parent
ASSETS = {'/smart.js','/reminder.js','/sw.js','/KC-Orchestra-north.mp3','/KC-Orchestra-south.mp3','/KC-Orchestra-prepare.mp3', '/KC-Orchestra-exit.mp3', '/manifest.webmanifest', '/icon-180.png', '/icon-192.png', '/icon-512.png','/index.html', '/style.css', '/skyline.webp', '/streetcar.svg',
          '/app.js', '/journey.js', '/navigation.js', '/motion.js', '/streets.js', '/tracks.js',
          '/vendor/leaflet.js', '/vendor/leaflet.css'}
lock = threading.Lock()
cache = {}


def read_feed(kind, key):
    url = 'https://api.goswift.ly/real-time/kcata/gtfs-rt-' + kind
    with urlopen(Request(url, headers={'Authorization': key}), timeout=6) as response:
        feed = FeedMessage.FromString(response.read())
    now = time.time()
    stamp = feed.header.timestamp
    if not -30 <= now - stamp <= 90:
        return []
    rows = []
    for entity in feed.entity:
        item = entity.trip_update if kind == 'trip-updates' else entity.vehicle
        trip = item.trip
        if (entity.is_deleted or trip.route_id != '601' or
                trip.schedule_relationship in (3, 7) or not trip.HasField('direction_id')):
            continue
        updated = min(stamp, item.timestamp or stamp)
        if not -30 <= now - updated <= 90:
            continue
        row = dict(direction=trip.direction_id, updated=updated, trip=trip.trip_id,
                   vehicle=item.vehicle.id, number=item.vehicle.label or item.vehicle.id,
                   day=trip.start_date)
        if kind == 'trip-updates':
            stops = {}
            for s in item.stop_time_update:
                if s.schedule_relationship in (1, 2):
                    continue
                arr, dep = s.arrival.time, s.departure.time
                if arr or dep:
                    stops[s.stop_id] = [arr or dep, dep or arr]
            if stops:
                rows.append(dict(row, stops=stops))
        elif item.HasField('position'):
            rows.append(dict(row, id=item.vehicle.id or trip.trip_id, lat=item.position.latitude, lon=item.position.longitude))
    return rows


def snapshot():
    with lock:
        if time.monotonic() >= cache.get('expires', 0):
            for name, kind in [('trips', 'trip-updates'), ('cars', 'vehicle-positions')]:
                try:
                    cache[name] = read_feed(kind, key)
                except Exception as error:
                    print(kind, type(error).__name__, flush=True)
                    cache[name] = []
            cache['expires'] = time.monotonic() + 15
        return json.dumps(dict(trips=cache['trips'], cars=cache['cars'], now=time.time())).encode()


class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        if self.path != "/api/live":
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def send_head(self):
        self.path = self.path.split('?')[0]
        if self.path == '/':
            self.path = '/index.html'
        if self.path not in ASSETS:
            self.send_error(404)
            return
        return super().send_head()

    def send_json(self, data):
        body=json.dumps(data).encode()
        self.send_response(200)
        self.send_header("Content-Type","application/json")
        self.send_header("Cache-Control","no-store")
        self.send_header("Content-Length",str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if self.path != "/api/reminder":
            return self.send_error(404)
        if self.headers.get("Content-Type")!="application/json" or self.headers.get("Sec-Fetch-Site","same-origin")!="same-origin":
            return self.send_error(403)
        try:
            size=int(self.headers["Content-Length"])
            if not 0<size<4096:
                raise ValueError()
            data=json.loads(self.rfile.read(size))
            result=push.register(data,snapshot)
        except (ValueError,KeyError,TypeError):
            return self.send_error(400)
        self.send_json(result)

    def do_GET(self):
        if self.path=="/api/push-key":
            return self.send_json(dict(key=push.public))
        if self.path != '/api/live':
            return super().do_GET()
        body = snapshot()
        self.send_response(200)
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == '__main__':
    os.chdir(ROOT)
    hosted = bool(os.getenv("RENDER"))
    key = os.getenv("SWIFTLY_API_KEY")
    if not key and not hosted:
        key = getpass.getpass("Swiftly key: ")
    if not key or not key.strip():
        raise SystemExit("Configure SWIFTLY_API_KEY in the service environment.")
    key = key.strip()
    threading.Thread(target=push.run,args=(snapshot,),daemon=True).start()
    host = "0.0.0.0" if hosted else "127.0.0.1"
    ThreadingHTTPServer((host, int(os.getenv("PORT", "3000"))), Handler).serve_forever()
