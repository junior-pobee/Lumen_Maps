# Lumen Maps

Discover places. Navigate possibilities.

Lumen Maps is a responsive mapping and exploration experience built for the Lumen ecosystem.

## Current foundation

- Interactive, zoomable world map powered by MapLibre GL JS
- OpenStreetMap map tiles and attribution
- Place and address search powered by OpenStreetMap Nominatim
- Browser-based current-location support
- Standard and dark map layers
- Route planning using the OSRM public demo routing service
- Saved places stored locally in the current browser
- Responsive desktop and mobile navigation

## Run locally

Start a local static server in this directory:

```bash
python -m http.server 8080
```

Then visit `http://localhost:8080`.

## Data providers and availability

Map tiles and geocoding depend on third-party OpenStreetMap services. Routing currently uses the public OSRM demo endpoint. These services have usage limits and are suitable for development and initial testing, not guaranteed production-scale service. Provider policies, coverage, and attribution requirements must be respected before expanding usage.

Live traffic, turn-by-turn voice guidance, transit coverage, offline map downloads, user accounts, and synchronized saved places are not implemented yet.

## Deployment

The repository includes a GitHub Actions workflow that publishes the static site to GitHub Pages. Enable GitHub Pages with **GitHub Actions** as its build and deployment source in repository settings.

## Technology

- HTML, CSS, JavaScript
- MapLibre GL JS
- OpenStreetMap
- Nominatim geocoding
- OSRM routing
