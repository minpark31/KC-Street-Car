# KC Streetcar ETA

**DEMO only.** All countdowns and travel times are simulated. Use the [official KC Streetcar site](https://kcstreetcar.org/) for service information.

Open `index.html` alongside `style.css`, `streetcar.svg`, `skyline.webp` and `app.js` in a browser. No build, dependencies, credentials or location access are required.

## Plan a sample trip

Choose northbound toward Riverfront or southbound toward UMKC. Changing direction reverses the trip, substituting the opposite loop stop where necessary. Only downstream destinations are available. Changing the origin keeps the destination when possible, otherwise it selects the next stop.

The whole-minute countdown starts with a fictional delay based on direction and origin. It stops at zero. The following two sample arrivals are seven and fifteen minutes later. Change origin or direction to start a new demo. Waiting rounds up to whole minutes. Riding assumes two minutes per stop interval. Total adds the two figures and excludes walking and transfers.

## Route data

The two full-length stop sequences in `app.js` were checked against the [KC Streetcar route map](https://kcstreetcar.org/route/) and [RideKC static GTFS](https://ridekc.org/static-gtfs) (route STCR, ID 601 in the checked feed). Each serves 18 stops. Northbound serves City Market and southbound serves Delaware. This demo omits short trips, service hours, disruptions and temporary reroutes.

## Real-time integration

[RideKC Open Data](https://ridekc.org/open-data/) provides static GTFS. It does not establish a real-time endpoint or authentication policy for this app. Confirm access to STCR predictions (GTFS Realtime Trip Updates or equivalent), terms, credentials, refresh limits and browser CORS support with RideKC or KC Streetcar. Keep any private key on a server. Match trips and stop IDs to current GTFS, check timestamps and cancellations, and show unavailable data when predictions are stale or missing. Keep simulated values labeled DEMO.

## Checks

Test at 320, 390, 768 and 1280 pixels. Switch directions and verify the loop stops. Choose the penultimate origin and confirm a single destination and two minutes of riding. Check that the waiting and total times decrease together and the timer stops at zero.

## Interface

Use the direction dropdown or the round arrow button to reverse the trip. The arrival card and From selector share the same origin. Stops lists the selected direction in order. Map opens the official route page online. More explains the simulation. The locally bundled skyline is an AI-generated illustration based on the design reference.

The stop count excludes boarding and includes the destination. Approximate miles come from cumulative distances along RideKC GTFS full-trip shapes, matching each stop to the nearest shape point. Union Station to River Market covers eight intervals and about 2.0 miles. Its 16-minute ride is illustrative.
