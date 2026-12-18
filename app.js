const $ = id => document.getElementById(id);
const state = { map: null, marker: null, userMarker: null, selected: null, routeLayer: "lumen-route", routeAlternatives: [], activeRoute: 0, routeWatchId: null, offRouteSince: 0, voiceEnabled: false, nearbyMarkers: [], nearbyPlaces: [], photoUrl: "", saved: [], layer: "realistic", mode: "explore", userLocation: null, locationWatchId: null, locationRequestId: 0, hasUserCentered: false, searchTimer: null, searchRequestId: 0, routeProfile: "driving", measureMode: null, measurePoints: [], measureMarkers: [], radarLayer: false, terrain: false };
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
function ensureMapEnhancements() {
  if (!state.map || !state.map.isStyleLoaded() || !state.map.getSource("openmaptiles")) return;
  const layers = state.map.getStyle().layers || [];
  const firstSymbol = layers.find(layer => layer.type === "symbol")?.id;
  const addLayer = layer => {
    if (state.map.getLayer(layer.id)) return;
    if (firstSymbol) state.map.addLayer(layer, firstSymbol);
    else state.map.addLayer(layer);
  };
  try {
    addLayer({
      id: "lumen-natural-greenery-v2",
      type: "fill",
      source: "openmaptiles",
      "source-layer": "landcover",
      minzoom: 7,
      filter: ["any", ["==", ["get", "class"], "wood"], ["in", ["get", "subclass"], ["literal", ["forest", "scrub", "shrubbery", "wood", "heath", "mangrove"]]]],
      paint: {
        "fill-color": ["match", ["get", "subclass"], ["scrub", "shrubbery", "heath"], "#70865b", ["forest", "wood", "mangrove"], "#3f704c", "#527650"],
        "fill-opacity": 0.48,
        "fill-outline-color": "rgba(132,170,113,0.42)"
      }
    });
  } catch (error) {
    console.warn("Lumen Maps greenery layer unavailable:", error);
  }
  try {
    addLayer({
      id: "lumen-path-network-v2",
      type: "line",
      source: "openmaptiles",
      "source-layer": "transportation",
      minzoom: 10,
      filter: ["any", ["in", ["get", "class"], ["literal", ["path", "track", "path_construction", "track_construction"]]], ["in", ["get", "subclass"], ["literal", ["pedestrian", "path", "footway", "cycleway", "steps", "bridleway", "corridor"]]]],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": ["match", ["get", "subclass"], ["cycleway"], "#58bfa0", ["footway", "pedestrian", "steps"], "#e8d0a3", ["bridleway"], "#c49b6d", "#cbb18a"],
        "line-width": ["interpolate", ["linear"], ["zoom"], 10, 0.8, 17, 3.1],
        "line-opacity": 0.98,
        "line-dasharray": ["match", ["get", "subclass"], ["footway", "steps"], ["literal", [1.5, 1.3]], ["cycleway"], ["literal", [2.5, 1.3]], ["literal", [1, 0]]]
      }
    });
  } catch (error) {
    console.warn("Lumen Maps footpaths and cycling paths unavailable:", error);
  }
  try {
    addLayer({
      id: "lumen-road-construction-v1",
      type: "line",
      source: "openmaptiles",
      "source-layer": "transportation",
      minzoom: 10,
      filter: ["in", ["get", "class"], ["literal", ["motorway_construction", "trunk_construction", "primary_construction", "secondary_construction", "tertiary_construction", "minor_construction", "service_construction", "track_construction", "path_construction", "raceway_construction"]]],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": "#e6a34f",
        "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1, 17, 3.2],
        "line-dasharray": [2.5, 1.5],
        "line-opacity": 0.95
      }
    });
  } catch (error) {
    console.warn("Lumen Maps road construction layer unavailable:", error);
  }
  try {
    addLayer({
      id: "lumen-waterway-lines-v2",
      type: "line",
      source: "openmaptiles",
      "source-layer": "waterway",
      minzoom: 6,
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": "#55b5df",
        "line-width": ["interpolate", ["linear"], ["zoom"], 6, 0.8, 17, 3],
        "line-opacity": 0.92
      }
    });
  } catch (error) {
    console.warn("Lumen Maps waterways unavailable:", error);
  }

  const labelLayers = [
    {
      id: "lumen-neighbourhood-labels-v1",
      type: "symbol",
      source: "openmaptiles",
      "source-layer": "place",
      minzoom: 10,
      filter: ["all", ["has", "name"], ["in", ["get", "class"], ["literal", ["suburb", "quarter", "neighbourhood", "village", "hamlet", "borough", "isolated_dwelling"]]], ["<=", ["to-number", ["get", "rank"], 999], ["interpolate", ["linear"], ["zoom"], 10, 2, 15, 18, 19, 999]]],
      layout: {
        "text-field": ["coalesce", ["get", "name:en"], ["get", "name"]],
        "text-font": ["Noto Sans Bold"],
        "text-size": ["interpolate", ["linear"], ["zoom"], 10, 10, 16, 13, 19, 15],
        "text-max-width": 10,
        "text-padding": 2,
        
        "symbol-sort-key": ["to-number", ["get", "rank"], 99]
      },
      paint: {
        "text-color": "#ffffff",
        "text-halo-color": "rgba(0,0,0,0)",
        "text-halo-width": 0
      }
    },
    {
      id: "lumen-poi-name-labels-v1",
      type: "symbol",
      source: "openmaptiles",
      "source-layer": "poi",
      minzoom: 14,
      filter: ["all", ["has", "name"], ["!=", ["get", "name"], ""], ["<=", ["to-number", ["get", "rank"], 999], ["interpolate", ["linear"], ["zoom"], 14, 2, 17, 18, 20, 999]]],
      layout: {
        "text-field": ["coalesce", ["get", "name:en"], ["get", "name"]],
        "text-font": ["Noto Sans Bold"],
        "text-size": ["interpolate", ["linear"], ["zoom"], 14, 10, 17, 12, 20, 14],
        "text-max-width": 9,
        "text-padding": 3,
        "symbol-sort-key": ["to-number", ["get", "rank"], 999]
      },
      paint: {
        "text-color": "#ffffff",
        "text-halo-color": "rgba(0,0,0,0)",
        "text-halo-width": 0
      }
    },
    {
      id: "lumen-road-name-labels-v1",
      type: "symbol",
      source: "openmaptiles",
      "source-layer": "transportation_name",
      minzoom: 12,
      filter: ["all", ["has", "name"], ["!=", ["get", "name"], ""], ["<=", ["to-number", ["get", "rank"], 999], ["interpolate", ["linear"], ["zoom"], 12, 2, 17, 999]]],
      layout: {
        "symbol-placement": "line",
        "text-field": ["coalesce", ["get", "name:en"], ["get", "name"]],
        "text-font": ["Noto Sans Bold"],
        "text-size": ["interpolate", ["linear"], ["zoom"], 12, 9, 17, 11, 20, 12],
        "text-max-angle": 30,
        "text-padding": 2,
      },
      paint: {
        "text-color": "#ffffff",
        "text-halo-color": "rgba(0,0,0,0)",
        "text-halo-width": 0
      }
    },
    {
      id: "lumen-drainage-name-labels-v1",
      type: "symbol",
      source: "openmaptiles",
      "source-layer": "waterway",
      minzoom: 10,
      filter: ["all", ["has", "name"], ["!=", ["get", "name"], ""], ["<=", ["to-number", ["get", "rank"], 999], ["interpolate", ["linear"], ["zoom"], 10, 2, 17, 999]]],
      layout: {
        "symbol-placement": "line",
        "text-field": ["coalesce", ["get", "name:en"], ["get", "name"]],
        "text-font": ["Noto Sans Bold"],
        "text-size": ["interpolate", ["linear"], ["zoom"], 10, 10, 17, 13, 20, 15],
        "text-max-angle": 35,
        "text-padding": 1,
        
        "text-optional": false
      },
      paint: {
        "text-color": "#ffffff",
        "text-halo-color": "rgba(0,0,0,0)",
        "text-halo-width": 0
      }
    },
    {
      id: "lumen-water-name-labels-v1",
      type: "symbol",
      source: "openmaptiles",
      "source-layer": "water_name",
      minzoom: 12,
      filter: ["all", ["has", "name"], ["!=", ["get", "name"], ""], ["<=", ["to-number", ["get", "rank"], 999], ["interpolate", ["linear"], ["zoom"], 12, 2, 17, 999]]],
      layout: {
        "text-field": ["coalesce", ["get", "name:en"], ["get", "name"]],
        "text-font": ["Noto Sans Bold"],
        "text-size": ["interpolate", ["linear"], ["zoom"], 12, 10, 17, 13, 20, 15],
      },
      paint: {
        "text-color": "#ffffff",
        "text-halo-color": "rgba(0,0,0,0)",
        "text-halo-width": 0
      }
    }
  ];
  labelLayers.forEach(layer => {
    try {
      if (!state.map.getLayer(layer.id)) state.map.addLayer(layer);
    } catch (error) {
      console.warn("Lumen Maps place labels unavailable:", layer.id, error);
    }
  });
  (state.map.getStyle()?.layers || []).forEach(layer => {
    if (layer.type !== "symbol" || !state.map.getLayer(layer.id)) return;
    try {
      if (state.map.getPaintProperty(layer.id, "text-color") !== undefined) state.map.setPaintProperty(layer.id, "text-color", "#ffffff");
      if (state.map.getPaintProperty(layer.id, "text-halo-width") !== undefined) state.map.setPaintProperty(layer.id, "text-halo-width", 0);
    } catch (error) {}
  });
  try {
    addBuildingExtrusions();
  } catch (error) {
    console.warn("Lumen Maps 3D buildings unavailable:", error);
  }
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
    cooperativeGestures: false,
    dragPan: true,
    dragRotate: true,
    scrollZoom: true,
    doubleClickZoom: true,
    touchZoomRotate: true,
    keyboard: true,
    trackResize: true
  });
  state.map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-left");
  state.map.on("load", () => {
    setStatus("Finding live location");
    state.map.resize();
    state.map.dragPan.enable();
    state.map.touchZoomRotate.enable();
    state.map.scrollZoom.enable();
    requestAnimationFrame(() => state.map && state.map.resize());
    locateUser(false);
  });
  state.map.on("style.load", ensureMapEnhancements);
  state.map.on("idle", ensureMapEnhancements);
  state.map.on("zoomend", () => {
    if (!state.map) return;
    const zoom = state.map.getZoom();
    if (zoom >= 15.2 && state.map.getPitch() < 20) state.map.easeTo({ pitch: 42, duration: 650 });
    if (zoom < 13.5 && state.map.getPitch() > 5) state.map.easeTo({ pitch: 0, duration: 650 });
  });
  state.map.on("error", event => {
    if (event?.error) console.error("Lumen Maps map error:", event.error);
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
    if ((layer.type === "background" || layer.type === "fill" || layer.type === "fill-extrusion") && !["lumen-natural-greenery-v2", "lumen-building-extrusions"].includes(layer.id)) {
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
function makeMarker() {
  const element = document.createElement("div");
  element.className = "lumen-location-marker";
  element.setAttribute("aria-label", "Location marker");
  element.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="#f02d3a" stroke="#fff" stroke-width="2.5"/><circle cx="12" cy="12" r="3" fill="#fff"/></svg>';
  return element;
}
function setMarker(place) {
  if (state.marker) state.marker.remove();
  state.marker = new maplibregl.Marker({ element: makeMarker(), anchor: "center" })
    .setLngLat([Number(place.lon), Number(place.lat)])
    .addTo(state.map);
}
async function loadPlaceDetails(place) {
  const tags=place.tags||{};
  const facts=[tags.amenity,tags.shop,tags.tourism,tags.opening_hours,tags.phone,tags.website,tags["addr:street"],tags["addr:city"]].filter(Boolean);
  $("preview-description").textContent=[place.display_name,...facts].filter(Boolean).join(" · ")||"Place details from OpenStreetMap.";
  const query=encodeURIComponent(place.name||"");
  try {
    const response=await fetchSearchJson("https://www.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch="+query+"&gsrnamespace=6&gsrlimit=1&prop=imageinfo&iiprop=url&iiurlwidth=640&format=json&origin=*",8000);
    const page=Object.values(response.query?.pages||{})[0];
    const imageUrl=page?.imageinfo?.[0]?.thumburl||page?.imageinfo?.[0]?.url;
    if(imageUrl){state.photoUrl=imageUrl;$("place-photo").src=imageUrl;$("place-photo-wrap").classList.remove("hidden");}
    else {$("place-photo-wrap").classList.add("hidden");state.photoUrl="";}
  }catch(error){$("place-photo-wrap").classList.add("hidden");}
}
function openStreetView(place=state.selected) {
  if(!place)return;
  const url="https://www.google.com/maps/@?api=1&map_action=pano&viewpoint="+place.lat+","+place.lon;
  window.open(url,"_blank","noopener");
}
function openPlaceOnGoogle(place=state.selected) {
  if(!place)return;
  window.open("https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(place.name||place.display_name||place.lat+","+place.lon),"_blank","noopener");
}
function showSelected(place) {
  const latitude = Number(place.lat);
  const longitude = Number(place.lon);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
    toast("This search result has invalid map coordinates. Try another result.");
    return;
  }
  state.selected = { ...place, lat: latitude, lon: longitude };
  setMarker(state.selected);
  state.map.stop();
  state.map.flyTo({ center: [longitude, latitude], zoom: 17.2, speed: 1.05, curve: 1.35, essential: true });
  $("preview-title").textContent = place.name || place.display_name || "Selected place";
  $("preview-description").textContent = place.display_name || "Coordinates selected on the map.";
  $("place-photo-wrap").classList.add("hidden");
  loadPlaceDetails(place);
  $("place-preview").classList.remove("hidden");
  $("directions-card").classList.add("hidden");
  setStatus("Showing " + (place.name || "selected place"));
  toast("Showing " + (place.name || "your selected place") + " on the map.");
}
async function fetchSearchJson(url, timeoutMs = 9000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { headers: { Accept: "application/json" }, cache: "no-store", signal: controller.signal });
    if (!response.ok) throw new Error("Search provider returned " + response.status);
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}
function normalizePlaceText(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
function distanceBetweenPlaces(a, b) {
  const radians = value => value * Math.PI / 180;
  const dLat = radians(b.lat - a.lat);
  const dLon = radians(b.lon - a.lon);
  const lat1 = radians(a.lat);
  const lat2 = radians(b.lat);
  const value = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}
function rankPlaceResults(items, query) {
  const wanted = normalizePlaceText(query);
  const explicitCountry = /\b(ghana|nigeria|togo|benin|ivory coast|cote d ivoire|united states|usa|united kingdom|uk|canada|france|germany|south africa|kenya|japan|india|australia)\b/i.test(query);
  const anchor = state.userLocation || { lat: 5.6037, lon: -0.1870 };
  const unique = new Map();
  items.forEach(place => {
    const name = normalizePlaceText(place.name);
    const display = normalizePlaceText(place.display_name);
    const country = normalizePlaceText(place.country || place.address?.country || "");
    const full = name + " " + display;
    let score = 0;
    if (name === wanted) score += 1400;
    else if (name.startsWith(wanted)) score += 1050;
    else if (name.includes(wanted)) score += 760;
    else if (full.includes(wanted)) score += 430;
    if (!explicitCountry && /\b(ghana|greater accra|accra)\b/.test(country + " " + display)) score += 240;
    if (state.userLocation) score += Math.max(0, 160 - distanceBetweenPlaces(anchor, place) * 1.4);
    else score += Math.max(0, 90 - distanceBetweenPlaces(anchor, place) * 0.8);
    if (/school|university|college|hospital|airport|stadium|market|mall|hotel|restaurant|church|mosque/i.test(query) && place.type) {
      if (normalizePlaceText(place.type).includes(wanted.split(" ").slice(-1)[0])) score += 45;
    }
    place.searchScore = score;
    const key = normalizePlaceText(place.name) + "|" + place.lat.toFixed(4) + "|" + place.lon.toFixed(4);
    const existing = unique.get(key);
    if (!existing || score > existing.searchScore) unique.set(key, place);
  });
  return [...unique.values()].sort((a, b) => b.searchScore - a.searchScore).slice(0, 8);
}
async function geocode(query) {
  const anchor = state.userLocation || { lat: 5.6037, lon: -0.1870 };
  const photon = new URL("https://photon.komoot.io/api/");
  photon.search = new URLSearchParams({ q: query, limit: "20", lang: "en", lat: String(anchor.lat), lon: String(anchor.lon), location_bias_scale: "0.3" });
  const arcgis = new URL("https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates");
  arcgis.search = new URLSearchParams({ SingleLine: query, f: "json", outFields: "PlaceName,Place_addr,City,Region,Country,Type", maxLocations: "12", outSR: "4326", location: anchor.lon + "," + anchor.lat, distance: "200000" });
  const collected = [];
  const [photonResult, arcgisResult] = await Promise.allSettled([
    fetchSearchJson(photon.toString(), 10000),
    fetchSearchJson(arcgis.toString(), 10000)
  ]);
  if (photonResult.status === "fulfilled") {
    (photonResult.value.features || []).forEach(feature => {
      const p = feature.properties || {};
      const coordinates = feature.geometry?.coordinates || [];
      const longitude = Number(coordinates[0]);
      const latitude = Number(coordinates[1]);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return;
      const name = p.name || p["name:en"] || "";
      const locality = p.city || p.locality || p.district || p.county || "";
      const display = [name, p.street, p.housenumber, locality, p.state, p.country].filter(Boolean).join(", ");
      collected.push({ lat: latitude, lon: longitude, name: name || display || query, display_name: display || query, country: p.country || "", type: p.type || p.osm_value || p.osm_key || "", source: "Photon" });
    });
  }
  if (arcgisResult.status === "fulfilled") {
    (arcgisResult.value.candidates || []).forEach(candidate => {
      const point = candidate.location || {};
      const latitude = Number(point.y);
      const longitude = Number(point.x);
      if (!candidate.address || !Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return;
      const attributes = candidate.attributes || {};
      collected.push({ lat: latitude, lon: longitude, name: attributes.PlaceName || candidate.address, display_name: candidate.address, country: attributes.Country || "", type: attributes.Type || "", source: "ArcGIS" });
    });
  }
  if (!collected.length) {
    const nominatim = new URL("https://nominatim.openstreetmap.org/search");
    const west = anchor.lon - 3.5;
    const east = anchor.lon + 3.5;
    const south = anchor.lat - 3.0;
    const north = anchor.lat + 3.0;
    nominatim.search = new URLSearchParams({ q: query, format: "jsonv2", limit: "12", addressdetails: "1", viewbox: [west, north, east, south].join(","), bounded: "0" });
    const data = await fetchSearchJson(nominatim.toString(), 11000);
    (data || []).forEach(place => {
      const latitude = Number(place.lat);
      const longitude = Number(place.lon);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return;
      collected.push({ lat: latitude, lon: longitude, name: place.name || place.display_name?.split(",")[0] || query, display_name: place.display_name || query, country: place.address?.country || "", type: place.type || place.class || "", source: "OpenStreetMap" });
    });
  }
  const ranked = rankPlaceResults(collected, query);
  if (!ranked.length && photonResult.status === "rejected" && arcgisResult.status === "rejected") throw new Error("Place search is temporarily unavailable. Check your connection and try again.");
  return ranked;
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
      toast("No matching place found. Try adding the town or city.");
      return;
    }
    renderResults(results);
    showSelected(results[0]);
    box.classList.remove("visible");
  } catch (error) {
    if (requestId !== state.searchRequestId) return;
    box.innerHTML = '<div class="search-empty">Search could not be completed. Check your connection and try again.</div>';
    box.classList.add("visible");
    setStatus("Search unavailable");
    toast(error.message || "Place search failed.");
  }
}
function escapeText(value) {
  return String(value).replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
}
function updateUserLocation(position, forceCenter = false) {
  const place = {
    name: "My location",
    display_name: "Your live position",
    lat: Number(position.coords.latitude),
    lon: Number(position.coords.longitude)
  };
  if (!Number.isFinite(place.lat) || !Number.isFinite(place.lon)) return;
  const firstFix = !state.userLocation;
  state.userLocation = place;
  if (!state.userMarker) {
    const element = makeMarker();
    element.dataset.userLocation = "true";
    state.userMarker = new maplibregl.Marker({ element, anchor: "center" }).setLngLat([place.lon, place.lat]).addTo(state.map);
  } else {
    state.userMarker.setLngLat([place.lon, place.lat]);
  }
  if (forceCenter || (firstFix && !state.selected && !state.hasUserCentered)) {
    state.map.stop();
    state.map.flyTo({ center: [place.lon, place.lat], zoom: 15, speed: 1.1, curve: 1.25, essential: true });
    state.hasUserCentered = true;
    toast("Live location found.");
  }
  if (!state.selected) setStatus("Live location");
}
function locateUser(forceCenter = false) {
  if (!navigator.geolocation) {
    toast("Location is unavailable. Open Lumen Maps in a browser with location access.");
    return;
  }
  const requestId = ++state.locationRequestId;
  toast("Finding your live location…");
  navigator.geolocation.getCurrentPosition(position => {
    if (requestId !== state.locationRequestId) return;
    updateUserLocation(position, forceCenter);
    if (state.locationWatchId === null) {
      state.locationWatchId = navigator.geolocation.watchPosition(nextPosition => {
        if (requestId !== state.locationRequestId) return;
        updateUserLocation(nextPosition, false);
      }, error => {
        if (error.code === 1) {
          toast("Location permission is blocked. Allow location access for Lumen Maps in your browser settings.");
          if (state.locationWatchId !== null) navigator.geolocation.clearWatch(state.locationWatchId);
          state.locationWatchId = null;
        }
      }, { enableHighAccuracy: true, timeout: 60000, maximumAge: 5000 });
    }
  }, error => {
    if (requestId !== state.locationRequestId) return;
    if (error.code === 1) {
      toast("Location permission is blocked. Allow location access for Lumen Maps in your browser settings.");
      return;
    }
    if (state.locationWatchId === null) {
      state.locationWatchId = navigator.geolocation.watchPosition(position => {
        if (requestId !== state.locationRequestId) return;
        updateUserLocation(position, forceCenter);
        forceCenter = false;
      }, watchError => {
        if (watchError.code === 1) {
          toast("Allow location access for Lumen Maps in your browser settings.");
          if (state.locationWatchId !== null) navigator.geolocation.clearWatch(state.locationWatchId);
          state.locationWatchId = null;
        }
      }, { enableHighAccuracy: false, timeout: 60000, maximumAge: 30000 });
    }
    if (error.code === 3) toast("GPS is taking longer than usual. Still trying to find your location…");
    else toast("Couldn't get a GPS fix yet. Check that device location is enabled.");
  }, { enableHighAccuracy: true, timeout: 30000, maximumAge: 10000 });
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
async function fetchRoute(origin, destination, profile) {
  const coordinates = origin.lon + "," + origin.lat + ";" + destination.lon + "," + destination.lat;
  const profilePath = profile === "driving" ? "driving" : profile === "cycling" ? "cycling" : "foot";
  const endpoints = [
    "https://router.project-osrm.org/route/v1/" + profilePath + "/" + coordinates + "?alternatives=3&overview=full&geometries=geojson&steps=true",
    "https://routing.openstreetmap.de/routed-" + (profile === "driving" ? "car" : profile === "cycling" ? "bicycle" : "foot") + "/route/v1/driving/" + coordinates + "?alternatives=3&overview=full&geometries=geojson&steps=true"
  ];
  let lastError;
  for (const endpoint of endpoints) {
    try {
      const data = await fetchSearchJson(endpoint, 18000);
      if (data.code === "Ok" && data.routes?.length) return data.routes;
      lastError = new Error("No route was found for this travel mode.");
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error("Routing is temporarily unavailable.");
}
function clearRoute() {
  state.routeAlternatives = [];
  state.activeRoute = 0;
  if (!state.map) return;
  for (let index = 0; index < 4; index++) {
    const id = index === 0 ? state.routeLayer : state.routeLayer + "-" + index;
    if (state.map.getLayer(id)) state.map.removeLayer(id);
    if (state.map.getSource(id)) state.map.removeSource(id);
  }
  if (state.routeWatchId !== null && navigator.geolocation) navigator.geolocation.clearWatch(state.routeWatchId);
  state.routeWatchId = null;
}
function renderRoute(index = 0) {
  const route = state.routeAlternatives[index];
  if (!route) return;
  state.activeRoute = index;
  for (let i = 0; i < state.routeAlternatives.length; i++) {
    const id = i === 0 ? state.routeLayer : state.routeLayer + "-" + i;
    if (state.map.getLayer(id)) state.map.setPaintProperty(id, "line-opacity", i === index ? .98 : .38);
    if (state.map.getLayer(id)) state.map.setPaintProperty(id, "line-width", i === index ? 6 : 3);
  }
  const bounds = new maplibregl.LngLatBounds();
  route.geometry.coordinates.forEach(point => bounds.extend(point));
  state.map.fitBounds(bounds, { padding: { top: 115, bottom: 145, left: 55, right: 55 }, maxZoom: 16, duration: 850 });
  const minutes = Math.round(route.duration / 60);
  const km = (route.distance / 1000).toFixed(1);
  const steps = route.legs?.flatMap(leg => leg.steps || []) || [];
  const instruction = step => {
    const type = step.maneuver?.type || "continue";
    const modifier = step.maneuver?.modifier ? " " + step.maneuver.modifier : "";
    const road = step.name ? " onto " + step.name : "";
    if (type === "arrive") return "Arrive at your destination";
    if (type === "depart") return "Head " + (step.maneuver?.modifier || "forward") + road;
    if (type === "turn" || type === "end of road" || type === "fork") return "Turn" + modifier + road;
    if (type === "roundabout" || type === "rotary") return "Enter the roundabout" + road;
    if (type === "merge") return "Merge" + modifier + road;
    if (type === "on ramp") return "Take the ramp" + road;
    return "Continue" + road;
  };
  const guidance = steps.slice(0, 14).map((step, i) => '<li><strong>' + instruction(step) + '</strong><small>' + (step.distance >= 1000 ? (step.distance / 1000).toFixed(1) + " km" : Math.round(step.distance) + " m") + '</small></li>').join("");
  const alternatives = state.routeAlternatives.map((item, i) => '<button class="route-alternative ' + (i === index ? "active" : "") + '" data-route-index="' + i + '"><strong>' + (i === 0 ? "Best route" : "Alternative " + (i + 1)) + '</strong><span>' + (item.distance / 1000).toFixed(1) + ' km · ' + Math.round(item.duration / 60) + ' min</span></button>').join("");
  $("route-summary").innerHTML = '<div class="route-metrics"><strong>' + km + ' km</strong><span>About ' + minutes + ' min · ' + state.routeProfile + '</span></div><div class="route-alternatives">' + alternatives + '</div><ol class="route-steps">' + guidance + '</ol><button class="secondary-button" id="voice-guidance">' + (state.voiceEnabled ? "Turn voice guidance off" : "Start voice guidance") + '</button>';
  $("route-summary").querySelectorAll("[data-route-index]").forEach(button => button.addEventListener("click", () => renderRoute(Number(button.dataset.routeIndex))));
  $("voice-guidance").addEventListener("click", toggleVoiceGuidance);
  setStatus("Route displayed");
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
    const origin = await resolvePoint(originText);
    const destination = state.selected && normalizePlaceText(destinationText) === normalizePlaceText(state.selected.name || state.selected.display_name) ? state.selected : await resolvePoint(destinationText);
    const routes = await fetchRoute(origin, destination, state.routeProfile);
    clearRoute();
    state.routeAlternatives = routes;
    routes.forEach((route, index) => {
      const id = index === 0 ? state.routeLayer : state.routeLayer + "-" + index;
      state.map.addSource(id, { type: "geojson", data: { type: "Feature", properties: {}, geometry: route.geometry } });
      state.map.addLayer({ id, type: "line", source: id, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": index === 0 ? "#4caeff" : "#8cadd0", "line-width": index === 0 ? 6 : 3, "line-opacity": index === 0 ? .98 : .38 } });
    });
    renderRoute(0);
    state.routeWatchId = navigator.geolocation?.watchPosition(position => {
      const current = { lat: position.coords.latitude, lon: position.coords.longitude };
      const remaining = distanceBetweenPlaces(current, destination);
      const routeCoordinates = routes[state.activeRoute].geometry.coordinates;
      const closest = routeCoordinates.reduce((best, point) => Math.min(best, distanceBetweenPlaces(current, { lat: point[1], lon: point[0] })), Infinity);
      if (closest > .25 && remaining > .3) {
        const now = Date.now();
        if (!state.offRouteSince || now - state.offRouteSince > 20000) {
          state.offRouteSince = now;
          toast("You may be off route. Recalculating your journey…");
          calculateRoute();
        }
      } else state.offRouteSince = 0;
    }, () => {}, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
  } catch (error) {
    $("route-summary").textContent = error.message || "Route planning failed.";
    toast(error.message || "Route planning failed.");
  } finally {
    button.disabled = false;
    button.innerHTML = 'Find directions <span>→</span>';
  }
}
function toggleVoiceGuidance() {
  state.voiceEnabled = !state.voiceEnabled;
  if (!state.voiceEnabled) {
    window.speechSynthesis?.cancel();
    toast("Voice guidance turned off.");
    renderRoute(state.activeRoute);
    return;
  }
  if (!("speechSynthesis" in window)) {
    state.voiceEnabled = false;
    toast("Voice guidance is not supported on this device.");
    return;
  }
  const route = state.routeAlternatives[state.activeRoute];
  const first = route?.legs?.flatMap(leg => leg.steps || []).find(step => step.maneuver?.type !== "depart");
  const text = first ? "Your route is ready. " + (first.name ? "Continue on " + first.name : "Continue ahead") : "Your route is ready.";
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "en-GH";
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
  toast("Voice guidance enabled.");
  renderRoute(state.activeRoute);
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
function renderNearbyResults(places, categoryLabel, radiusKm = 150) {
  const box = $("nearby-modal-results");
  box.replaceChildren();
  if (!places.length) {
    box.innerHTML = '<div class="search-empty">No named ' + escapeText(categoryLabel) + ' found within ' + radiusKm + ' km of this area.</div>';
    box.classList.add("visible");
    return;
  }
  places.forEach((place, index) => {
    const row = document.createElement("article");
    row.className = "nearby-result";
    const details = document.createElement("div");
    details.className = "nearby-result-details";
    const title = document.createElement("strong");
    title.className = "nearby-result-name";
    title.textContent = place.name;
    const address = document.createElement("small");
    address.className = "nearby-result-address";
    address.textContent = place.display_name || categoryLabel;
    const distance = document.createElement("span");
    distance.className = "nearby-result-distance";
    distance.textContent = place.distanceKm.toFixed(2) + " km away";
    details.append(title, address, distance);
    const actions = document.createElement("div");
    actions.className = "nearby-result-actions";
    const open = document.createElement("button");
    open.type = "button";
    open.className = "nearby-result-open";
    open.textContent = "View";
    open.addEventListener("click", () => {
      box.classList.remove("visible");
      showSelected(place);
    });
    const directions = document.createElement("button");
    directions.type = "button";
    directions.className = "nearby-result-directions";
    directions.textContent = "Directions";
    directions.addEventListener("click", () => {
      state.selected = place;
      openDirections(place);
      $("origin-input").value = state.userLocation ? "My location" : "";
      $("destination-input").value = place.name;
      if (state.userLocation) calculateRoute();
      else toast("Set your starting point to get directions.");
    });
    actions.append(open, directions);
    row.append(details, actions);
    box.append(row);
  });
  box.classList.add("visible");
}
function closeNearbyModal() {
  $("nearby-modal").classList.add("hidden");
  document.body.classList.remove("nearby-modal-open");
  $("sidebar").classList.remove("nearby-sidebar-hidden");
  $("explore-fab").classList.remove("nearby-sidebar-hidden");
  if (state.map) requestAnimationFrame(() => state.map.resize());
}
function nearbyCacheKey(category, center) {
  return "lumen-nearby-v3:" + category + ":" + center.lat.toFixed(2) + ":" + center.lng.toFixed(2);
}
function normalizeNearbyPlaces(elements, center, radiusKm) {
  const unique = new Map();
  (elements || []).forEach(item => {
    const tags = item.tags || {};
    const latitude = Number(item.lat ?? item.center?.lat);
    const longitude = Number(item.lon ?? item.center?.lon);
    const name = String(tags.name || tags.brand || "").trim();
    if (!name || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
    const distanceKm = distanceBetweenPlaces({ lat: center.lat, lon: center.lng }, { lat: latitude, lon: longitude });
    if (distanceKm > radiusKm) return;
    const address = [tags["addr:street"], tags["addr:suburb"], tags["addr:city"]].filter(Boolean).join(", ");
    const place = { lat: latitude, lon: longitude, name, display_name: address || name, distanceKm, tags };
    const key = name.toLowerCase().replace(/\s+/g, " ") + "|" + latitude.toFixed(4) + "|" + longitude.toFixed(4);
    const existing = unique.get(key);
    if (!existing || distanceKm < existing.distanceKm) unique.set(key, place);
  });
  return [...unique.values()].sort((a, b) => a.distanceKm - b.distanceKm);
}
function showNearbyPlacesOnMap(places) {
  state.nearbyMarkers.forEach(marker => marker.remove());
  state.nearbyMarkers = [];
  places.slice(0, 120).forEach(place => {
    const el = document.createElement("button");
    el.type = "button";
    el.className = "nearby-map-marker";
    el.textContent = "•";
    el.title = place.name;
    el.setAttribute("aria-label", place.name);
    el.addEventListener("click", () => showSelected(place));
    state.nearbyMarkers.push(new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat([place.lon, place.lat]).addTo(state.map));
  });
}
async function findNearby(category) {
  const labels = { restaurant:"restaurants",cafe:"cafés",supermarket:"markets",hotel:"hotels",hospital:"hospitals",fuel:"fuel stations",school:"schools",bank:"banks",police:"police stations",museum:"museums",attraction:"attractions",pharmacy:"pharmacies" };
  const filters = {
    restaurant:'["amenity"="restaurant"]',
    cafe:'["amenity"="cafe"]',
    supermarket:'["shop"~"supermarket|convenience|mall|marketplace"]',
    hotel:'["tourism"~"hotel|guest_house"]',
    hospital:'["amenity"~"hospital|clinic"]',
    fuel:'["amenity"="fuel"]',
    school:'["amenity"="school"]',
    bank:'["amenity"="bank"]',
    police:'["amenity"="police"]',
    museum:'["tourism"="museum"]',
    attraction:'["tourism"~"attraction|viewpoint"]',
    pharmacy:'["amenity"="pharmacy"]'
  };
  if (!filters[category]) return;
  const requestId = ++state.searchRequestId;
  const box = $("nearby-modal-results");
  const categoryLabel = labels[category];
  $("nearby-modal-title").textContent = "Nearby " + categoryLabel;
  $("nearby-modal-subtitle").textContent = "Opening nearby places…";
  box.innerHTML = '<div class="search-empty">Preparing nearby ' + escapeText(categoryLabel) + '…</div>';
  $("nearby-modal").classList.remove("hidden");
  document.body.classList.add("nearby-modal-open");
  $("sidebar").classList.add("nearby-sidebar-hidden");
  $("explore-fab").classList.add("nearby-sidebar-hidden");
  if (state.map) requestAnimationFrame(() => state.map.resize());
  const mapCenter = state.map ? state.map.getCenter() : null;
  const center = state.userLocation && state.hasUserCentered && mapCenter && distanceBetweenPlaces(
    { lat: state.userLocation.lat, lon: state.userLocation.lon },
    { lat: mapCenter.lat, lon: mapCenter.lng }
  ) < 0.15
    ? { lat: state.userLocation.lat, lng: state.userLocation.lon }
    : mapCenter
      ? { lat: mapCenter.lat, lng: mapCenter.lng }
      : state.userLocation
        ? { lat: state.userLocation.lat, lng: state.userLocation.lon }
        : null;
  if (!center) {
    box.innerHTML = '<div class="search-empty">The map location is not ready yet. Your nearby places window is open; wait for the map or allow location access, then try again.</div>';
    $("nearby-modal-subtitle").textContent = "Waiting for a location";
    return;
  }
  const cacheKey = nearbyCacheKey(category, center);
  let cached = null;
  try {
    const raw = localStorage.getItem(cacheKey);
    if (raw) cached = JSON.parse(raw);
  } catch (error) {}
  if (cached && Array.isArray(cached.places) && cached.places.length) {
    state.nearbyPlaces = cached.places;
    showNearbyPlacesOnMap(state.nearbyPlaces);
    renderNearbyResults(state.nearbyPlaces, categoryLabel, cached.radiusKm || 15);
    $("nearby-modal-subtitle").textContent = "Showing " + cached.places.length + " saved places · Checking for updates";
  } else {
    box.innerHTML = '<div class="search-empty">Searching for all named ' + escapeText(categoryLabel) + ' nearby. Saved results will appear immediately when available.</div>';
  }
  if (navigator.onLine === false) {
    if (cached && Array.isArray(cached.places) && cached.places.length) {
      $("nearby-modal-subtitle").textContent = "Showing saved places · Offline";
    } else {
      box.innerHTML = '<div class="search-empty">You are offline. The nearby window is ready, but places must be loaded once while connected before they can be shown offline.</div>';
      $("nearby-modal-subtitle").textContent = "Offline · No saved places for this area";
    }
    return;
  }
  const endpoints = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter"
  ];
  const radii = [15, 50, 100, 150];
  let lastError = "";
  let found = [];
  let foundRadius = 0;
  for (const radiusKm of radii) {
    if (requestId !== state.searchRequestId) return;
    const metres = radiusKm * 1000;
    const query = '[out:json][timeout:35];(node' + filters[category] + '(around:' + metres + ',' + center.lat + ',' + center.lng + ');way' + filters[category] + '(around:' + metres + ',' + center.lat + ',' + center.lng + ');relation' + filters[category] + '(around:' + metres + ',' + center.lat + ',' + center.lng + '););out center tags;';
    let data = null;
    for (const endpoint of endpoints) {
      let controller;
      let timeoutId;
      try {
        controller = new AbortController();
        timeoutId = window.setTimeout(() => controller.abort(), 38000);
        const response = await fetch(endpoint, {
          method: "POST",
          headers: { "Accept": "application/json", "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
          body: "data=" + encodeURIComponent(query),
          signal: controller.signal,
          cache: "no-store",
          credentials: "omit"
        });
        if (!response.ok) {
          lastError = "HTTP " + response.status + " from " + endpoint;
          continue;
        }
        const result = await response.json();
        if (!Array.isArray(result.elements)) {
          lastError = "The nearby places provider returned an invalid data response";
          continue;
        }
        data = result;
        break;
      } catch (error) {
        lastError = error?.name === "AbortError" ? "The nearby places request timed out" : String(error?.message || "Network request failed");
      } finally {
        if (timeoutId) window.clearTimeout(timeoutId);
      }
    }
    if (requestId !== state.searchRequestId) return;
    if (!data) {
      if (cached && Array.isArray(cached.places) && cached.places.length) {
        $("nearby-modal-subtitle").textContent = "Showing " + cached.places.length + " saved places · Live refresh unavailable";
      } else {
        box.innerHTML = '<div class="search-empty">Live place data could not be reached just now. The pop-up is still available. Check your connection and tap the category again to retry.</div>';
        $("nearby-modal-subtitle").textContent = "Waiting for a data connection";
      }
      console.warn("Lumen Maps nearby search failed:", lastError);
      return;
    }
    const radiusResults = normalizeNearbyPlaces(data.elements, center, radiusKm);
    if (radiusResults.length) {
      found = radiusResults;
      foundRadius = radiusKm;
      state.nearbyPlaces = found;
      showNearbyPlacesOnMap(found);
      renderNearbyResults(found, categoryLabel, radiusKm);
      $("nearby-modal-subtitle").textContent = "Found " + found.length + " places · Within " + radiusKm + " km · Sorted nearest first";
      try {
        localStorage.setItem(cacheKey, JSON.stringify({ savedAt: Date.now(), radiusKm, places: found }));
      } catch (error) {}
      break;
    }
    $("nearby-modal-subtitle").textContent = "No matches within " + radiusKm + " km · Expanding search";
  }
  if (requestId !== state.searchRequestId) return;
  if (!found.length && cached && Array.isArray(cached.places) && cached.places.length) {
    state.nearbyPlaces = cached.places;
    showNearbyPlacesOnMap(cached.places);
    renderNearbyResults(cached.places, categoryLabel, cached.radiusKm || 15);
    $("nearby-modal-subtitle").textContent = "Showing saved places · No live matches returned";
    return;
  }
  if (!found.length) {
    state.nearbyPlaces = [];
    showNearbyPlacesOnMap([]);
    renderNearbyResults([], categoryLabel, 150);
    $("nearby-modal-subtitle").textContent = "No matching named places found within 150 km";
  }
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
  $("locate-button").addEventListener("click", () => {
    state.selected = null;
    if (state.marker) {
      state.marker.remove();
      state.marker = null;
    }
    $("place-preview").classList.add("hidden");
    $("search-input").value = "";
    $("search-results").classList.remove("visible");
    setStatus("Live location");
    locateUser(true);
  });
  $("locate-card").addEventListener("click", () => locateUser(true));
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
  $("street-view").addEventListener("click", () => openStreetView());
  $("open-google-maps").addEventListener("click", () => openPlaceOnGoogle());

  $("world-card").addEventListener("click", () => state.map.flyTo({ center: [0, 20], zoom: 2.5, pitch: 0, bearing: 0, duration: 1200 }));
  $("sheet-toggle").addEventListener("click", () => $("sidebar").classList.toggle("collapsed"));
  const toggleExplorePanel = () => {
    const open = $("sidebar").classList.contains("collapsed");
    $("sidebar").classList.toggle("collapsed", !open);
    $("explore-fab").setAttribute("aria-expanded", String(open));
    $("mobile-explore-trigger").setAttribute("aria-expanded", String(open));
    document.body.classList.toggle("map-expanded-active", open);
    if (state.map) requestAnimationFrame(() => state.map.resize());
  };
  $("explore-fab").addEventListener("click", toggleExplorePanel);
  $("mobile-explore-trigger").addEventListener("click", toggleExplorePanel);
  $("close-sidebar").addEventListener("click", () => {
    $("sidebar").classList.add("collapsed");
    $("explore-fab").setAttribute("aria-expanded", "false");
    $("mobile-explore-trigger").setAttribute("aria-expanded", "false");
    document.body.classList.remove("map-expanded-active");
    if (state.map) requestAnimationFrame(() => state.map.resize());
  });
  $("view-globe").addEventListener("click", () => setMapView("globe"));
  $("view-city").addEventListener("click", () => setMapView("realistic"));
  document.querySelectorAll("[data-mode]").forEach(button => button.addEventListener("click", () => setMode(button.dataset.mode)));
  document.querySelectorAll("[data-category]").forEach(button => button.addEventListener("click", () => findNearby(button.dataset.category)));
  $("nearby-modal-close").addEventListener("click", closeNearbyModal);
  $("nearby-modal").addEventListener("click", event => { if (event.target === $("nearby-modal")) closeNearbyModal(); });
  document.addEventListener("keydown", event => { if (event.key === "Escape" && !$("nearby-modal").classList.contains("hidden")) closeNearbyModal(); });
}
document.addEventListener("DOMContentLoaded", () => {
  bindEvents();
  loadSaved();
  initMap();
  const resizeMap = () => {
    if (!state.map) return;
    state.map.resize();
    state.map.dragPan.enable();
  };
  window.addEventListener("resize", resizeMap, { passive: true });
  window.addEventListener("orientationchange", () => window.setTimeout(resizeMap, 250), { passive: true });
  if (window.visualViewport) window.visualViewport.addEventListener("resize", resizeMap, { passive: true });
  if ("ResizeObserver" in window) {
    const mapObserver = new ResizeObserver(resizeMap);
    mapObserver.observe($("map"));
    mapObserver.observe(document.querySelector(".map-stage"));
  }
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
  $("terrain-view").addEventListener("click", () => {
    state.terrain=!state.terrain;
    if (state.terrain) {
      ensureMapEnhancements();
      addBuildingExtrusions();
    }
    state.map.easeTo({pitch:state.terrain?58:0,duration:650});
    toast(state.terrain?"3D perspective and available building models enabled.":"Map perspective reset.");
  });
  $("satellite-view").addEventListener("click", () => setRasterView("satellite"));
  $("offline-info").addEventListener("click", () => toast("Offline region downloads need tile storage and provider licensing. Not available in this static build yet."));
  $("traffic-info").addEventListener("click", () => toast("Live traffic requires a traffic-data API key. No live traffic feed is connected yet."));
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
