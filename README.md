# KC Streetcar ETA

Live Swiftly predictions for KCATA route 601. Check [official service information](https://kcstreetcar.org/) before travel.

Install with `python -m pip install -r requirements.txt` in a virtual environment. Run `python server.py` and enter the key at the hidden prompt or provide SWIFTLY_API_KEY through a secret manager. Open http://localhost:3000. Use HTTPS for remote GPS. Keep the preview private.

## Plan a trip

Choose northbound toward Riverfront or southbound toward UMKC. Changing direction reverses the trip, substituting the opposite loop stop where necessary. Only downstream destinations are available. Changing the origin keeps the destination when possible, otherwise it selects the next stop.

The countdown shows the next departures at the selected platform. Trip totals use the first reachable departure with a prediction at the destination, plus both walks. Missing estimates appear as dashes.

## Route data

The two full-length stop sequences in `app.js` were checked against the [KC Streetcar route map](https://kcstreetcar.org/route/) and [RideKC static GTFS](https://ridekc.org/static-gtfs) (route STCR, ID 601 in the checked feed). Each serves 18 stops. Northbound serves City Market and southbound serves Delaware.

## Real-time integration

The server reads Swiftly trip updates and vehicle positions for kcata, caching results for 15 seconds per process. Use one instance for the shared 180 requests per 15 minutes quota. Data expires after 90 seconds. Recheck platformIds against RideKC static GTFS after changes.

## Checks

Check both directions, walking time, live vehicle markers and unavailable predictions. Run `node tests/walking.cjs` for walking tests.

## Interface

Use the direction dropdown or the round arrow button to reverse the trip. The arrival card and From selector share the same origin. Stops lists the selected direction in order. Map displays the geographic route with an optional link to the official street map. The bottom navigation switches views directly and keeps your trip in memory. More explains the simulation. The locally bundled skyline is an AI-generated illustration based on the design reference.

The stop count excludes boarding and includes the destination. Approximate miles come from cumulative distances along RideKC GTFS full-trip shapes, matching each stop to the nearest shape point. Union Station to River Market covers eight intervals and about 2.0 miles. Its 16-minute ride is illustrative.

## Walking and location

Use HTTPS or localhost for the optional browser location prompt. Tap **Use current location** for a one-time position fix. This app keeps GPS coordinates in page memory. **Clear walks** removes the selected endpoints. If permission is denied, select stations manually.

**Final destination** accepts a popular place, latitude and longitude, or a KC address. Station and landmark suggestions appear immediately. After a 350 ms pause, text queries of at least two characters go to the [Photon public demo API](https://photon.komoot.io/) using OpenStreetMap data and a fixed KC search center. No key is needed for low-volume testing. For production use a hosted plan or self-hosted geocoder with appropriate capacity. Coordinates and preset places work offline.

The app compares RideKC GTFS platform coordinates across valid directional trips and minimizes combined straight-line walking distance. A manual endpoint stays fixed. Changing a station recalculates the walks. If both endpoints match one station, the planner suggests a direct walk. Points more than about 10 miles from the line are excluded.

Walk estimates assume 80 meters per minute, rounded up. They do not account for sidewalks, crossings, accessibility or barriers. The optional navigation mode below uses separate pedestrian routes. Trip totals remain DEMO estimates.

The two walking rows show distance and rounded minutes separately. For example, 200 m to the platform and 500 m after the ride give 3 + 7 = 10 minutes walking. With a 3-minute platform wait and a 12-minute ride the trip totals 25 minutes. Unset walking legs have no estimate and are excluded from the total.

## Map guidance

Open Map and tap **GPS only**. Allow location and keep Map visible. The blue dot follows the device. Drag to stop centering or use Show trip for the overview. Stop tracking or leave Map to release the GPS watch. A recalculated trip keeps its new origin until changed or cleared.

The blue path follows the selected section of the RideKC STCR shape in tracks.js. Gray shows the remaining line. The solid purple line shows the active walking route during navigation. Tap a station for its name. Walking directions opens Google Maps with the target coordinates only when selected.

Guidance compares remaining distance along the route (or distance to the final walking destination) with the best recent progress. Three readings at least three seconds apart and more than 85 meters or three accuracy radii behind trigger a new trip from the current position. Fixes older than 30 seconds or less accurate than 50 meters are rejected. Detours and GPS drift can cause false alerts. This cannot identify a vehicle or guarantee the correct platform. Follow posted signs and use marked crossings. Arrival times remain simulated.

Leaflet 1.9.4 is bundled under its BSD license in vendor/LICENSE. OpenStreetMap receives tile requests revealing the viewed area and IP address. Basic GPS tracking runs in the browser. Navigation additionally shares pedestrian endpoints as described below. See the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/) before scaling. No live vehicle feed is used.

### Using the full-screen map

Search at the top or tap a stop or point on the map and choose **Start here** or **Directions here**. Pan to pause automatic centering, pinch or use the zoom controls, and tap the target icon to start or resume following the phone. **Show trip** frames the route while GPS checks continue. Expand the time panel to review the trip steps. **Open in Google Maps** passes the destination to Google for a separate transit or walking route. Google may suggest different stops or times.

### Guided trip

Select a final place, choose Map → Navigation, allow location and keep Map open with the screen awake. This is an optional foreground feature. Ordinary tracking does not enable external pedestrian routing. The phone can suspend updates in the background. Check posted signs and vehicle announcements.

1. Follow the purple walking line and the current maneuver. The walking list opens automatically and follows your progress. The banner shows the distance and next maneuver. The browser requests pedestrian directions from the public [FOSSGIS OSRM service](https://routing.openstreetmap.de/) using OpenStreetMap data. It sends the current fix and walking target for each new route or recalculation. No key is required for low-volume testing. Use a dedicated routing provider for production. The public service can fail or be unavailable. Google Maps is offered as a fallback.
2. Tap **I’m on board** when boarding. GPS can also infer boarding from movement along the selected route after reaching the station. Near the previous stop the app shows an alert and attempts speech and vibration, subject to browser and device support. A one-stop ride alerts immediately on boarding. Alerts depend on GPS, not streetcar telemetry.
3. At the exit stop the app prompts you to exit. Slow GPS readings near the platform can trigger the final walk. Tap **I’m off** to switch manually. A destination station alone ends the trip there. **End trip** or leaving Map cancels guidance.

The app cannot confirm boarding or getting off. GPS errors, missing speed, stop delays and muted audio can cause early, late or missed prompts. Walking routes may lack street names or accessible crossings. Summary times remain simulated.

### Street names

The walking banner and turn list use street names from the pedestrian route. For unnamed paths, the app labels a nearby street as a landmark when available. This lookup runs locally against streets.js, a simplified extract of [2025 US Census TIGER/Line Jackson County roads](https://www2.census.gov/geo/tiger/TIGER2025/ROADS/tl_2025_29095_roads.zip) around the streetcar corridor. It considers road segments within 36 meters, favoring alignment with the walk. Nearby names are approximate and may differ from signage.

## Render beta

Create a Blueprint from this branch using render.yaml. Enter SWIFTLY_API_KEY in Render’s secret prompt. The free service sleeps after 15 idle minutes. Check /api/live after startup for recent trip and car timestamps. A successful homepage health check alone only indicates that the server is running.
