const $ = id => document.getElementById(id);
const state = { map: null, marker: null, userMarker: null, selected: null, routeLayer: "lumen-route", saved: [], layer: "realistic", mode: "explore", userLocation: null, locationWatchId: null, searchTimer: null, searchRequestId: 0, geocodeQueue: Promise.resolve(), lastGeocodeAt: 0, routeProfile: "driving", measureMode: null, measurePoints: [], measureMarkers: [], radarLayer: false, terrain: false };
function savedStorageKey() { return "lumen-maps-saved"; }
function persistSaved() {
  localStorage.setItem("lumen-maps-saved", JSON.stringify(state.saved));
}
const globeStyle = {
  version: 8,
  sources: { base: { type: "raster", tiles: ["https://basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png"], tileSize: 256, attribution: "© OpenStreetMap contributors © CARTO" } },
  layers: [{ id: "base", type: "raster", source: "base", minzoom: 0, maxzoom: 19 }],
  projection: { type: "globe" },
  sky: { "sky-color": "#c9e4f1", "horizon-color": "#eef4f5", "fog-color": "#d9e9ed", "sky-horizon-blend": 0.7 }
};
const realisticStyle = "https://tiles.openfreemap.org/styles/fiord";

function toast(message) {
  const node = $("toast");
  node.textContent = message;
  node.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => node.classList.remove("show"), 2800);
}
function setStatus(value) {
  $("map-status-text").textContent = value.toUpperCase();
}
function initMap() {
  if (!window.maplibregl) {
    toast("The map library could not load. Check your connection and refresh.");
    return;
  }
  state.map = new maplibregl.Map({
    container: "map",
    style: realisticStyle,
    center: [0, 18],
    zoom: 2.7,
    minZoom: 1.5,
    maxZoom: 20,
    pitch: 0,
    bearing: 0,
    attributionControl: true,
    cooperativeGestures: false
  });
  state.map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-left");
  state.map.on("load", () => {
    setStatus("Finding live location");
    state.map.resize();
    locateUser();
  });
  state.map.on("mousemove", event => {
    const { lng, lat } = event.lngLat;
    $("coordinates").textContent = `${lat.toFixed(4)}°, ${lng.toFixed(4)}°`;
  });
  state.map.on("click", event => {
    if (state.measureMode) { addMeasurePoint(event.lngLat); return; }
    if (event.originalEvent.target.closest(".maplibregl-marker")) return;
    showSelected({
      name: "Selected coordinates",
      display_name: `${event.lngLat.lat.toFixed(5)}, ${event.lngLat.lng.toFixed(5)}`,
      lat: event.lngLat.lat,
      lon: event.lngLat.lng
    });
  });
}
function applySatelliteBase() {
  if (!state.map || state.layer !== "realistic" || !state.map.isStyleLoaded()) return;
  const layers = state.map.getStyle()?.layers || [];
  if (!state.map.getSource("lumen-satellite-source")) {
    state.map.addSource("lumen-satellite-source", {
      type: "raster",
      tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
      tileSize: 256,
      maxzoom: 19,
      attribution: "Imagery © Esri, Maxar, Earthstar Geographics and contributors"
    });
  }
  if (!state.map.getLayer("lumen-satellite-base")) {
    const firstLayer = layers[0]?.id;
    state.map.addLayer({
      id: "lumen-satellite-base",
      type: "raster",
      source: "lumen-satellite-source",
      paint: { "raster-opacity": 1, "raster-fade-duration": 250 }
    }, firstLayer);
  }
  state.map.getStyle().layers.forEach(layer => {
    if (layer.type === "background" || layer.type === "fill" || layer.type === "fill-extrusion") {
      state.map.setLayoutProperty(layer.id, "visibility", "none");
    }
  });
}
function addBuildingExtrusions() {
  if (!state.map || state.layer !== "realistic" || state.map.getLayer("lumen-building-extrusions")) return;
  const layers = state.map.getStyle()?.layers || [];
  if (!layers.some(layer => layer["source-layer"] === "building")) return;
  const firstSymbol = layers.find(layer => layer.type === "symbol")?.id;
  state.map.addLayer({ id: "lumen-building-extrusions", type: "fill-extrusion", source: "openmaptiles", "source-layer": "building", minzoom: 14, paint: {
    "fill-extrusion-color": ["interpolate", ["linear"], ["coalesce", ["get", "render_height"], ["get", "height"], 8], 0, "#b8a18a", 30, "#8e7866", 100, "#76685e"],
    "fill-extrusion-height": ["coalesce", ["get", "render_height"], ["get", "height"], 8],
    "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], ["get", "min_height"], 0],
    "fill-extrusion-opacity": 0.88,
    "fill-extrusion-vertical-gradient": true
  } }, firstSymbol);
}
function makeMarker(color = "#c1ceff") {
  const element = document.createElement("div");
  element.style.width = "17px";
  element.style.height = "17px";
  element.style.borderRadius = "50%";
  element.style.background = color;
  element.style.border = "4px solid rgba(255,255,255,.95)";
  element.style.boxShadow = "0 0 0 7px rgba(174,193,255,.2),0 4px 16px rgba(0,0,0,.45)";
  return element;
}
function setMarker(place, color) {
  if (state.marker) state.marker.remove();
  state.marker = new maplibregl.Marker({ element: makeMarker(color), anchor: "center" })
    .setLngLat([Number(place.lon), Number(place.lat)])
    .addTo(state.map);
}
function showSelected(place) {
  state.selected = place;
  setMarker(place);
  state.map.flyTo({ center: [Number(place.lon), Number(place.lat)], zoom: Math.max(state.map.getZoom(), 13), speed: 1.15, curve: 1.35 });
  $("preview-title").textContent = place.name || place.display_name || "Selected place";
  $("preview-description").textContent = place.display_name || "Coordinates selected on the map.";
  $("place-preview").classList.remove("hidden");
  $("directions-card").classList.add("hidden");
  setStatus("Place selected");
}
function geocode(query) {
  const run = async () => {
    const photon = new URL("https://photon.komoot.io/api/");
    photon.search = new URLSearchParams({ q: query, limit: "8", lang: "en" });
    let photonError = null;
    try {
      const response = await fetch(photon.toString(), { headers: { Accept: "application/json" }, cache: "no-store" });
      if (!response.ok) throw new Error("Photon search returned " + response.status);
      const data = await response.json();
      const results = (data.features || []).map(feature => {
        const p = feature.properties || {};
        const coordinates = feature.geometry?.coordinates || [];
        const label = [p.name, p.street, p.housenumber, p.city || p.locality || p.district, p.state, p.country].filter(Boolean).join(", ");
        return { lat: String(coordinates[1]), lon: String(coordinates[0]), name: p.name || label || "Selected place", display_name: label || p.label || query };
      }).filter(place => Number.isFinite(Number(place.lat)) && Number.isFinite(Number(place.lon)));
      if (results.length) return results;
    } catch (error) {
      photonError = error;
    }
    const nominatim = new URL("https://nominatim.openstreetmap.org/search");
    nominatim.search = new URLSearchParams({ q: query, format: "jsonv2", limit: "8", addressdetails: "1" });
    try {
      const response = await fetch(nominatim.toString(), { headers: { Accept: "application/json" }, cache: "no-store" });
      if (!response.ok) throw new Error("Nominatim search returned " + response.status);
      const data = await response.json();
      return (data || []).map(place => ({
        lat: String(place.lat),
        lon: String(place.lon),
        name: place.name || place.display_name?.split(",")[0] || query,
        display_name: place.display_name || query
      })).filter(place => Number.isFinite(Number(place.lat)) && Number.isFinite(Number(place.lon)));
    } catch (error) {
      throw new Error("Place search could not connect. Check your internet connection and try again.");
    }
  };
  const task = state.geocodeQueue.then(run, run);
  state.geocodeQueue = task.then(() => undefined, () => undefined);
  return task;
}
function renderResults(items) {
  const box = $("search-results");
  box.replaceChildren();
  if (!items.length) {
    box.innerHTML = '<div class="search-empty">No matching places found. Try another search.</div>';
    box.classList.add("visible");
    return;
  }
  items.forEach(item => {
    const button = document.createElement("button");
    button.className = "search-result";
    button.type = "button";
    button.innerHTML = '<span class="result-pin">⌖</span><span class="result-copy"><strong></strong><small></small></span>';
    button.querySelector("strong").textContent = item.name || item.display_name.split(",")[0];
    button.querySelector("small").textContent = item.display_name;
    button.addEventListener("click", () => {
      $("search-input").value = item.name || item.display_name.split(",")[0];
      box.classList.remove("visible");
      showSelected(item);
    });
    box.append(button);
  });
  box.classList.add("visible");
}
async function searchPlaces(query) {
  const requestId = ++state.searchRequestId;
  const box = $("search-results");
  box.innerHTML = '<div class="search-empty">Searching for ' + escapeText(query) + '…</div>';
  box.classList.add("visible");
  setStatus("Searching places");
  try {
    const results = await geocode(query);
    if (requestId !== state.searchRequestId) return;
    if (!results.length) {
      renderResults([]);
      setStatus("No places found");
      toast("No matching place found. Try a more specific name.");
      return;
    }
    renderResults(results);
    showSelected(results[0]);
    box.classList.remove("visible");
    setStatus("Showing " + (results[0].name || "selected place"));
  } catch (error) {
    if (requestId !== state.searchRequestId) return;
    box.innerHTML = '<div class="search-empty">Search failed. Check your connection and try again.</div>';
    box.classList.add("visible");
    setStatus("Search unavailable");
    toast(error.message || "Search could not be completed.");
  }
}
function escapeText(value) {
  return String(value).replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
}
function locateUser() {
  if (!navigator.geolocation) {
    toast("Location services are not available in this browser.");
    return;
  }
  if (state.locationWatchId !== null) {
    navigator.geolocation.clearWatch(state.locationWatchId);
    state.locationWatchId = null;
  }
  toast("Finding your live location…");
  state.locationWatchId = navigator.geolocation.watchPosition(position => {
    const place = {
      name: "My location",
      display_name: "Your live position",
      lat: position.coords.latitude,
      lon: position.coords.longitude
    };
    const firstFix = !state.userLocation;
    state.userLocation = place;
    if (!state.userMarker) {
      const element = makeMarker("#36dca6");
      element.dataset.userLocation = "true";
      state.userMarker = new maplibregl.Marker({ element, anchor: "center" }).addTo(state.map);
    }
    state.userMarker.setLngLat([Number(place.lon), Number(place.lat)]);
    if (firstFix && !state.selected) {
      state.map.flyTo({ center: [Number(place.lon), Number(place.lat)], zoom: 15, speed: 1.1, curve: 1.25 });
      toast("Live location enabled.");
    }
    if (!state.selected) setStatus("Live location");
  }, error => {
    const message = error.code === 1 ? "Allow location access in your browser to use live location." : "Your location could not be determined right now.";
    toast(message);
    state.locationWatchId = null;
  }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 });
}
function openDirections(place) {
  $("directions-card").classList.remove("hidden");
  $("place-preview").classList.add("hidden");
  if (place) $("destination-input").value = place.display_name || place.name || "";
  $("sidebar").classList.add("collapsed");
  if (state.userLocation && !$("origin-input").value) $("origin-input").value = "My location";
  setStatus("Route planner");
}
function clearRoute() {
  if (state.map.getLayer(state.routeLayer)) state.map.removeLayer(state.routeLayer);
  if (state.map.getSource(state.routeLayer)) state.map.removeSource(state.routeLayer);
}
async function resolvePoint(value) {
  if (value.trim().toLowerCase() === "my location" && state.userLocation) return state.userLocation;
  const items = await geocode(value);
  if (!items.length) throw new Error(`We couldn't find "${value}".`);
  return items[0];
}
async function calculateRoute() {
  const originText = $("origin-input").value.trim();
  const destinationText = $("destination-input").value.trim();
  if (!originText || !destinationText) {
    toast("Enter both a starting point and a destination.");
    return;
  }
  const button = $("route-button");
  button.disabled = true;
  button.textContent = "Planning route…";
  $("route-summary").textContent = "";
  try {
    const [origin, destination] = await Promise.all([resolvePoint(originText), resolvePoint(destinationText)]);
    if (state.routeProfile !== "driving") throw new Error("Walking and cycling routes need a separate routing provider. The connected public service currently supports driving only.");
    const coords = `${origin.lon},${origin.lat};${destination.lon},${destination.lat}`;
    const response = await fetch(`https://router.project-osrm.org/route/v1/${state.routeProfile}/${coords}?overview=full&geometries=geojson&steps=true`);
    if (!response.ok) throw new Error("The routing service is unavailable.");
    const data = await response.json();
    if (data.code !== "Ok" || !data.routes?.length) throw new Error("No driving route was found for these locations.");
    const route = data.routes[0];
    clearRoute();
    state.map.addSource(state.routeLayer, { type: "geojson", data: { type: "Feature", properties: {}, geometry: route.geometry } });
    state.map.addLayer({ id: state.routeLayer, type: "line", source: state.routeLayer, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#9eafff", "line-width": 5, "line-opacity": .95 } });
    const bounds = new maplibregl.LngLatBounds();
    route.geometry.coordinates.forEach(point => bounds.extend(point));
    state.map.fitBounds(bounds, { padding: { top: 110, bottom: 100, left: 65, right: 65 }, maxZoom: 15, duration: 1000 });
    const km = (route.distance / 1000).toFixed(1);
    const minutes = Math.round(route.duration / 60);
    const steps = route.legs?.[0]?.steps || [];
    const guidance = steps.slice(0, 7).map((step, index) => `${index + 1}. ${step.name || "Continue"} · ${(step.distance / 1000).toFixed(1)} km`).join("\n");
    $("route-summary").textContent = `${km} km · about ${minutes} min by car.\n${guidance}`;
    setStatus("Route displayed");
  } catch (error) {
    $("route-summary").textContent = error.message || "Route planning failed.";
    toast(error.message || "Route planning failed.");
  } finally {
    button.disabled = false;
    button.innerHTML = 'Find route <span>→</span>';
  }
}
function loadSaved() {
  try {
    state.saved = JSON.parse(localStorage.getItem(savedStorageKey()) || "[]");
  } catch {
    state.saved = [];
  }
  renderSaved();
}
function saveSelected() {
  if (!state.selected) return;
  if (state.saved.some(place => place.display_name === state.selected.display_name)) {
    toast("This place is already saved.");
    return;
  }
  state.saved.unshift({ name: state.selected.name || "Saved place", display_name: state.selected.display_name, lat: Number(state.selected.lat), lon: Number(state.selected.lon) });
  persistSaved();
  renderSaved();
  toast("Place saved on this device.");
}
function renderSaved() {
  $("saved-count").textContent = String(state.saved.length);
  const list = $("saved-list");
  list.replaceChildren();
  if (!state.saved.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "Places you save will appear here.";
    list.append(empty);
    return;
  }
  state.saved.forEach((place, index) => {
    const row = document.createElement("div");
    row.className = "saved-place";
    const name = document.createElement("span");
    name.textContent = place.name;
    const open = document.createElement("button");
    open.textContent = "Open ↗";
    open.addEventListener("click", () => showSelected(place));
    const remove = document.createElement("button");
    remove.textContent = "×";
    remove.setAttribute("aria-label", "Remove saved place");
    remove.addEventListener("click", async () => {
      const place = state.saved[index];
      state.saved.splice(index, 1);
      persistSaved();
      renderSaved();
    });
    row.append(name, open, remove);
    list.append(row);
  });
}
function setMode(mode) {
  state.mode = mode;
  document.querySelectorAll("[data-mode]").forEach(button => button.classList.toggle("active", button.dataset.mode === mode));
  $("saved-panel").classList.toggle("visible", mode === "saved");
  if (mode === "directions") openDirections();
  if (mode === "explore") {
    $("directions-card").classList.add("hidden");
    $("place-preview").classList.add("hidden");
  }
  if (mode === "saved") {
    $("directions-card").classList.add("hidden");
    $("place-preview").classList.add("hidden");
  }
  if (mode === "explore" || mode === "saved") $("sidebar").classList.remove("collapsed");
}
function findNearby(category) {
  const center = state.map.getCenter();
  $("sidebar").classList.add("collapsed");
  $("explore-fab").setAttribute("aria-expanded", "false");
  const label = category.replaceAll("_", " ");
  $("search-input").value = `${label} near ${center.lat.toFixed(4)}, ${center.lng.toFixed(4)}`;
  searchPlaces(`${label} near ${center.lat.toFixed(4)}, ${center.lng.toFixed(4)}`);
  toast(`Searching for nearby ${label}…`);
}
function setMapView(view) {
  if (!state.map || state.layer === view) return;
  state.layer = view;
  $("view-globe").classList.toggle("active", view === "globe");
  $("view-city").classList.toggle("active", view === "realistic");
  if (view === "globe") {
    state.map.setStyle(globeStyle);
    state.map.setProjection({ type: "globe" });
    state.map.easeTo({ center: [0, 18], zoom: 1.7, pitch: 0, bearing: 0, duration: 1100 });
    $("map-status-text").textContent = "GLOBAL GLOBE";
    $("map-credit").textContent = "© OpenStreetMap contributors · © CARTO · MapLibre";
  } else {
    state.map.setStyle(realisticStyle);
    state.map.setProjection({ type: "mercator" });
    state.map.easeTo({ center: state.userLocation ? [state.userLocation.lon, state.userLocation.lat] : [0, 18], zoom: state.userLocation ? 14.5 : 2.7, pitch: 0, bearing: 0, duration: 850 });
    $("map-status-text").textContent = "STREET MAP";
    $("map-credit").textContent = "© OpenStreetMap contributors · OpenFreeMap · MapLibre";
  }
}
function toggleExpandedMap(force) {
  const expanded = typeof force === "boolean" ? force : !document.body.classList.contains("map-expanded-active");
  document.body.classList.toggle("map-expanded-active", expanded);
  const button = $("expand-map");
  button.setAttribute("aria-pressed", String(expanded));
  button.setAttribute("aria-label", expanded ? "Exit expanded map" : "Expand map");
  button.title = expanded ? "Exit expanded map" : "Expand map";
  button.innerHTML = expanded
    ? '<svg viewBox="0 0 24 24"><path d="M8 8H3v5M16 8h5v5M3 11l6-6M21 11l-6-6M8 16H3v-5M16 16h5v-5M3 13l6 6M21 13l-6 6"/></svg>'
    : '<svg viewBox="0 0 24 24"><path d="M8 3H3v5M16 3h5v5M3 16v5h5M21 16v5h-5"/></svg>';
  requestAnimationFrame(() => state.map?.resize());
  window.setTimeout(() => state.map?.resize(), 220);
  if (expanded) setStatus("Expanded map view");
  else if (state.map) setStatus(state.layer === "globe" ? "Global globe" : "Street map");
}

function bindEvents() {
  const submitPlaceSearch = () => {
    clearTimeout(state.searchTimer);
    const query = $("search-input").value.trim();
    if (query.length < 2) {
      toast("Enter a place name to search.");
      $("search-input").focus();
      return;
    }
    state.selected = null;
    searchPlaces(query);
  };
  $("place-search-form").addEventListener("submit", event => {
    event.preventDefault();
    submitPlaceSearch();
  });
  $("search-input").addEventListener("input", event => {
    clearTimeout(state.searchTimer);
    const query = event.target.value.trim();
    if (query.length < 2) {
      state.searchRequestId++;
      $("search-results").classList.remove("visible");
      return;
    }
    state.searchRequestId++;
    $("search-results").classList.remove("visible");
  });
  $("search-input").addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === "Search" || event.key === "Go" || event.keyCode === 13) {
      event.preventDefault();
      submitPlaceSearch();
    }
    if (event.key === "Escape") $("search-results").classList.remove("visible");
  });
  document.addEventListener("click", event => {
    if (!event.target.closest(".top-search")) $("search-results").classList.remove("visible");
  });
  $("locate-button").addEventListener("click", locateUser);
  $("locate-card").addEventListener("click", locateUser);
  $("zoom-in").addEventListener("click", () => state.map.zoomIn({ duration: 300 }));
  $("zoom-out").addEventListener("click", () => state.map.zoomOut({ duration: 300 }));
  $("compass-button").addEventListener("click", () => state.map.easeTo({ bearing: 0, pitch: 0, duration: 500 }));
  $("expand-map").addEventListener("click", toggleExpandedMap);
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && document.body.classList.contains("map-expanded-active")) toggleExpandedMap(false);
  });
  $("directions-from-place").addEventListener("click", () => openDirections(state.selected));
  $("save-place").addEventListener("click", saveSelected);
  $("preview-close").addEventListener("click", () => $("place-preview").classList.add("hidden"));
  $("close-directions").addEventListener("click", () => $("directions-card").classList.add("hidden"));
  $("route-button").addEventListener("click", calculateRoute);

  $("world-card").addEventListener("click", () => state.map.flyTo({ center: [0, 20], zoom: 2.5, pitch: 0, bearing: 0, duration: 1200 }));
  $("sheet-toggle").addEventListener("click", () => $("sidebar").classList.toggle("collapsed"));
  $("explore-fab").addEventListener("click", () => { const open = $("sidebar").classList.toggle("collapsed") === false; $("explore-fab").setAttribute("aria-expanded", String(open)); });
  $("close-sidebar").addEventListener("click", () => $("sidebar").classList.add("collapsed"));
  $("view-globe").addEventListener("click", () => setMapView("globe"));
  $("view-city").addEventListener("click", () => setMapView("realistic"));
  document.querySelectorAll("[data-mode]").forEach(button => button.addEventListener("click", () => setMode(button.dataset.mode)));
  document.querySelectorAll("[data-category]").forEach(button => button.addEventListener("click", () => findNearby(button.dataset.category)));
}
document.addEventListener("DOMContentLoaded", () => {
  bindEvents();
  loadSaved();
  initMap();
  window.addEventListener("resize", () => state.map?.resize());
});

function haversine(a,b) {
  const rad=value=>value*Math.PI/180;
  const dLat=rad(b[1]-a[1]),dLon=rad(b[0]-a[0]);
  const x=Math.sin(dLat/2)**2+Math.cos(rad(a[1]))*Math.cos(rad(b[1]))*Math.sin(dLon/2)**2;
  return 6371000*2*Math.atan2(Math.sqrt(x),Math.sqrt(1-x));
}
function polygonArea(points) {
  let area=0;
  const latitude=points.reduce((sum,point)=>sum+point[1],0)/points.length*Math.PI/180;
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length];
    area+=(b[0]-a[0])*Math.PI/180*(2+Math.sin(a[1]*Math.PI/180)+Math.sin(b[1]*Math.PI/180));
  }
  return Math.abs(area*6371000*6371000/2*Math.cos(latitude));
}
function clearMeasure() {
  state.measureMarkers.forEach(marker=>marker.remove());
  state.measureMarkers=[];
  state.measurePoints=[];
  state.measureMode=null;
  $("measure-readout").classList.add("hidden");
  document.querySelectorAll(".tool-chip").forEach(button=>button.classList.remove("active"));
}
function addMeasurePoint(point) {
  state.measurePoints.push([point.lng,point.lat]);
  state.measureMarkers.push(new maplibregl.Marker({color:"#d9c4a5"}).setLngLat(point).addTo(state.map));
  const count=state.measurePoints.length;
  let label=count+" points selected";
  if(state.measureMode==="distance"&&count>1){
    let metres=0;
    for(let i=1;i<count;i++)metres+=haversine(state.measurePoints[i-1],state.measurePoints[i]);
    label="Distance · "+(metres/1000).toFixed(2)+" km";
  }
  if(state.measureMode==="area"&&count>2)label="Estimated area · "+(polygonArea(state.measurePoints)/1000000).toFixed(3)+" km²";
  $("measure-readout").textContent=label+" · tap map to add points";
  $("measure-readout").classList.remove("hidden");
}
function activateMeasure(mode) {
  clearMeasure();
  state.measureMode=mode;
  $("tool-hint").textContent=mode==="distance"?"Tap points along a route to measure distance.":"Tap at least three boundary points to estimate area.";
  toast(mode==="distance"?"Distance measurement active.":"Area measurement active.");
}
async function toggleWeatherRadar() {
  if(state.radarLayer){
    if(state.map.getLayer("lumen-radar"))state.map.removeLayer("lumen-radar");
    if(state.map.getSource("lumen-radar"))state.map.removeSource("lumen-radar");
    state.radarLayer=false;
    toast("Weather radar hidden.");
    return;
  }
  try{
    const response=await fetch("https://api.rainviewer.com/public/weather-maps.json");
    if(!response.ok)throw new Error("Weather radar is temporarily unavailable.");
    const data=await response.json();
    const frame=data.radar&&data.radar.past&&data.radar.past.slice(-1)[0];
    if(!frame)throw new Error("No recent radar frame is available.");
    const tiles="https://tilecache.rainviewer.com"+frame.path+"/256/{z}/{x}/{y}/2/1_1.png";
    state.map.addSource("lumen-radar",{type:"raster",tiles:[tiles],tileSize:256,attribution:"Weather radar © RainViewer"});
    state.map.addLayer({id:"lumen-radar",type:"raster",source:"lumen-radar",paint:{"raster-opacity":0.68}});
    state.radarLayer=true;
    toast("Weather radar layer enabled.");
  }catch(error){toast(error.message||"Weather radar is unavailable.");}
}
function shareMap() {
  const center=state.map.getCenter();
  const url=location.origin+location.pathname+"?lat="+center.lat.toFixed(5)+"&lon="+center.lng.toFixed(5)+"&zoom="+state.map.getZoom().toFixed(1);
  if(navigator.share)navigator.share({title:"Lumen Maps location",url}).catch(()=>{});
  else if(navigator.clipboard)navigator.clipboard.writeText(url).then(()=>toast("Map link copied."));
  else toast("Sharing is not supported in this browser.");
}


document.addEventListener("DOMContentLoaded", () => {
  $("nearby-more").addEventListener("click", () => { $("explore-panel").scrollIntoView({behavior:"smooth",block:"start"}); toast("Choose a category to search around the map centre."); });
  $("measure-distance").addEventListener("click", () => activateMeasure("distance"));
  $("measure-area").addEventListener("click", () => activateMeasure("area"));
  $("clear-measure").addEventListener("click", clearMeasure);
  $("weather-layer").addEventListener("click", toggleWeatherRadar);
  $("share-map").addEventListener("click", shareMap);
  $("coordinates-tool").addEventListener("click", () => { const point=state.map.getCenter(); toast(point.lat.toFixed(5)+"°, "+point.lng.toFixed(5)+"°"); });
  $("terrain-view").addEventListener("click", () => { state.terrain=!state.terrain; state.map.easeTo({pitch:state.terrain?58:0,duration:650}); toast(state.terrain?"3D perspective enabled. Elevation data is not connected yet.":"Map perspective reset."); });
  $("satellite-view").addEventListener("click", () => setRasterView("satellite"));
  $("offline-info").addEventListener("click", () => toast("Offline region downloads need tile storage and provider licensing. Not available in this static build yet."));
  $("traffic-info").addEventListener("click", () => toast("Live traffic and road incidents need a licensed traffic-data provider. Not connected yet."));
  $("route-profile").addEventListener("change", event => { state.routeProfile=event.target.value; });
  $("nearby-more").addEventListener("click", () => $("explore-panel").scrollIntoView({behavior:"smooth",block:"start"}));
  const params=new URLSearchParams(location.search);
  if(params.has("lat")&&params.has("lon")){
    const lat=Number(params.get("lat")),lon=Number(params.get("lon")),zoom=Number(params.get("zoom"));
    if(Number.isFinite(lat)&&Number.isFinite(lon))state.map.once("load",()=>state.map.flyTo({center:[lon,lat],zoom:Number.isFinite(zoom)?zoom:13}));
  }
});

function setRasterView(kind) {
  if (kind === "satellite") {
    state.layer = "realistic";
    $("view-globe").classList.remove("active");
    $("view-city").classList.add("active");
    state.map.setStyle(realisticStyle);
    state.map.setProjection({ type: "mercator" });
    state.map.easeTo({ pitch: 0, bearing: 0, duration: 450 });
    state.map.once("style.load", applySatelliteBase);
    $("map-status-text").textContent = "SATELLITE VIEW";
    $("map-credit").textContent = "Imagery © Esri · Roads & place labels © OpenFreeMap · MapLibre";
    toast("Satellite imagery with road and place overlays enabled.");
    return;
  }
  state.layer = "terrain";
  state.map.setStyle({
    version: 8,
    sources: { topo: { type: "raster", tiles: ["https://tile.opentopomap.org/{z}/{x}/{y}.png"], tileSize: 256, attribution: "Map data © OpenStreetMap contributors, SRTM | Map style © OpenTopoMap" } },
    layers: [{ id: "topo", type: "raster", source: "topo" }]
  });
  state.map.easeTo({ pitch: 35, bearing: 0, duration: 550 });
  $("map-status-text").textContent = "TOPOGRAPHIC VIEW";
  $("map-credit").textContent = "© OpenStreetMap · OpenTopoMap · SRTM";
  toast("Topographic layer enabled.");
}

window.setTimeout(() => {
  const loader = document.getElementById("lumen-loader");
  if (loader) {
    loader.classList.add("is-hidden");
    window.setTimeout(() => loader.remove(), 400);
  }
}, 1400);
