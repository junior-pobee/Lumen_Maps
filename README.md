# Lumen Maps

Discover places. Navigate possibilities.

Lumen Maps is a responsive, account-free mapping and exploration experience for the Lumen ecosystem.

## Working features

- Interactive MapLibre map with realistic OpenFreeMap city mapping and 3D building extrusions where building data is available
- Globe projection and a separate global view
- Place, address and coordinate search using OpenStreetMap Nominatim
- Nearby discovery for food, cafés, hotels, hospitals, fuel, shops, schools, banks, police, museums, attractions and pharmacies
- Browser geolocation with permission
- Driving route planning through the public OSRM demo service, including route distance, estimated duration and available route steps
- Saved places stored locally in the current browser
- Satellite imagery layer using Esri World Imagery
- Topographic map layer using OpenTopoMap
- Recent weather radar overlay using RainViewer where the service is available
- Distance and approximate area measurement tools
- Shareable map-centre links
- Responsive desktop and mobile map interface

## Provider-dependent features not yet available

- Live traffic, congestion and road-incident feeds require a licensed traffic-data provider
- Walking and cycling route profiles require a routing provider that supports those profiles; the connected public OSRM demo endpoint currently provides driving routes only
- Offline region downloads and offline navigation require tile storage, caching and provider licensing work
- Voice turn-by-turn guidance, live transit, AR navigation, indoor maps, collaborative location sharing and synchronized collections are not connected yet
- Terrain mode currently displays topographic map data; it does not provide a full elevation-based 3D terrain mesh
- Place ratings, reviews and business opening hours depend on a suitable place-data provider and are not currently supplied by the geocoder

## Run locally

Start a local static server in this directory:

```bash
python -m http.server 8080
```

Then visit `http://localhost:8080`.

## Data provider notes

Map rendering, search, routing and weather radar use third-party services. Their coverage, availability, rate limits, terms and attribution requirements apply. The public OSRM demo endpoint is for limited use and is not a production routing guarantee.

## Deployment

The repository uses GitHub Actions to publish the static site to GitHub Pages. Set GitHub Pages to use **GitHub Actions** as its deployment source.

## Technology

- HTML, CSS and JavaScript
- MapLibre GL JS
- OpenFreeMap and OpenStreetMap data
- Nominatim geocoding
- OSRM public demo routing
- Esri World Imagery
- OpenTopoMap
- RainViewer weather radar
