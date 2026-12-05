const $ = id => document.getElementById(id);
const state = { map: null, marker: null, selected: null, routeLayer: "lumen-route", saved: [], layer: "standard", mode: "explore", userLocation: null, searchTimer: null, geocodeQueue: Promise.resolve(), lastGeocodeAt: 0, supabase: null, user: null, authMode: "signin", syncInProgress: false };
const SUPABASE_URL = "https://rzscnbieokanffsivacd.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_Ip0xFdbbCrmHuuMx3mJETw_7b-ZYIfE";
function savedStorageKey() {
  return state.user ? `lumen-maps-saved:${state.user.id}` : "lumen-maps-saved";
}
function persistSaved() {
  localStorage.setItem(savedStorageKey(), JSON.stringify(state.saved));
}
const standardStyle = {
  version: 8,
  sources: { base: { type: "raster", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256, attribution: "© OpenStreetMap contributors" } },
  layers: [{ id: "base", type: "raster", source: "base", minzoom: 0, maxzoom: 19 }]
};
const darkStyle = {
  version: 8,
  sources: { base: { type: "raster", tiles: ["https://basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"], tileSize: 256, attribution: "© OpenStreetMap contributors © CARTO" } },
  layers: [{ id: "base", type: "raster", source: "base", minzoom: 0, maxzoom: 19 }]
};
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
    style: standardStyle,
    center: [0, 18],
    zoom: 2.7,
    minZoom: 1.5,
    maxZoom: 19,
    attributionControl: true,
    cooperativeGestures: true
  });
  state.map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-left");
  state.map.on("load", () => {
    setStatus("World view");
    state.map.resize();
  });
  state.map.on("mousemove", event => {
    const { lng, lat } = event.lngLat;
    $("coordinates").textContent = `${lat.toFixed(4)}°, ${lng.toFixed(4)}°`;
  });
  state.map.on("click", event => {
    if (event.originalEvent.target.closest(".maplibregl-marker")) return;
    showSelected({
      name: "Selected coordinates",
      display_name: `${event.lngLat.lat.toFixed(5)}, ${event.lngLat.lng.toFixed(5)}`,
      lat: event.lngLat.lat,
      lon: event.lngLat.lng
    });
  });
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
    const wait = Math.max(0, 1100 - (Date.now() - state.lastGeocodeAt));
    if (wait) await new Promise(resolve => setTimeout(resolve, wait));
    state.lastGeocodeAt = Date.now();
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.search = new URLSearchParams({ q: query, format: "jsonv2", limit: "6", addressdetails: "1" });
    const response = await fetch(url, { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error("Place search is temporarily unavailable.");
    return response.json();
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
  try {
    const results = await geocode(query);
    renderResults(results);
  } catch (error) {
    renderResults([]);
    toast(error.message || "Search could not be completed.");
  }
}
function locateUser() {
  if (!navigator.geolocation) {
    toast("Location services are not available in this browser.");
    return;
  }
  toast("Finding your location…");
  navigator.geolocation.getCurrentPosition(position => {
    const place = {
      name: "My location",
      display_name: "Your current position",
      lat: position.coords.latitude,
      lon: position.coords.longitude
    };
    state.userLocation = place;
    state.map.flyTo({ center: [Number(place.lon), Number(place.lat)], zoom: 15, speed: 1.25 });
    setMarker(place, "#7ed7b3");
    setStatus("Your location");
    $("place-preview").classList.add("hidden");
    toast("Your location is on the map.");
  }, error => {
    const message = error.code === 1 ? "Allow location access in your browser to use this feature." : "Your location could not be determined right now.";
    toast(message);
  }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
}
function openDirections(place) {
  $("directions-card").classList.remove("hidden");
  $("place-preview").classList.add("hidden");
  if (place) $("destination-input").value = place.display_name || place.name || "";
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
    const coords = `${origin.lon},${origin.lat};${destination.lon},${destination.lat}`;
    const response = await fetch(`https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=true`);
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
    $("route-summary").textContent = `${km} km · about ${minutes} min by car. Estimated route from the available routing service.`;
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
async function saveSelected() {
  if (!state.selected) return;
  const exists = state.saved.some(place => place.display_name === state.selected.display_name);
  if (exists) {
    toast("This place is already saved.");
    return;
  }
  const place = { name: state.selected.name || "Saved place", display_name: state.selected.display_name, lat: Number(state.selected.lat), lon: Number(state.selected.lon) };
  state.saved.unshift(place);
  persistSaved();
  renderSaved();
  if (state.supabase && state.user) {
    const { data, error } = await state.supabase.from("lumen_maps_saved_places").insert({
      user_id: state.user.id,
      place_name: place.name,
      display_name: place.display_name,
      latitude: place.lat,
      longitude: place.lon
    }).select("id").single();
    if (error && error.code !== "23505") {
      toast("Saved on this device. Cloud sync will retry when available.");
      return;
    }
    if (data?.id) place.cloudId = data.id;
    persistSaved();
    renderSaved();
    toast("Place saved to your Lumen account.");
    return;
  }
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
      if (place.cloudId && state.supabase && state.user) {
        const { error } = await state.supabase.from("lumen_maps_saved_places").delete().eq("id", place.cloudId);
        if (error) {
          toast("Could not remove this saved place from your account.");
          return;
        }
      }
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
  $("sidebar").classList.remove("open");
}
function findNearby(category) {
  const center = state.map.getCenter();
  const label = category.replaceAll("_", " ");
  $("search-input").value = `${label} near ${center.lat.toFixed(4)}, ${center.lng.toFixed(4)}`;
  searchPlaces(`${label} near ${center.lat.toFixed(4)}, ${center.lng.toFixed(4)}`);
  toast(`Searching for nearby ${label}…`);
}
function toggleLayer() {
  state.layer = state.layer === "standard" ? "dark" : "standard";
  state.map.setStyle(state.layer === "dark" ? darkStyle : standardStyle);
  $("layers-button").title = state.layer === "dark" ? "Switch to standard map" : "Switch to dark map";
  $("map-credit").textContent = state.layer === "dark" ? "© OpenStreetMap contributors · © CARTO · MapLibre" : "© OpenStreetMap contributors · MapLibre";
  toast(state.layer === "dark" ? "Dark map layer enabled." : "Standard map layer enabled.");
}

function updateProfileButton() {
  const email = state.user?.email || "";
  $("profile-button").textContent = email ? email.slice(0, 1).toUpperCase() : "EP";
  $("profile-button").setAttribute("aria-label", state.user ? "Account settings" : "Sign in");
}
function updateAuthDialog() {
  const signedIn = Boolean(state.user);
  $("auth-title").textContent = signedIn ? "Your Lumen account" : state.authMode === "signup" ? "Create your account." : "Your world, saved.";
  $("auth-account-status").textContent = signedIn ? `Signed in as ${state.user.email || "your account"}. Your saved places sync across devices.` : "Sign in to sync saved places across your devices.";
  for (const [id, visible] of [["auth-form", !signedIn], ["auth-switch", !signedIn], ["auth-signout", signedIn]]) {
    const element = $(id);
    element.hidden = !visible;
    element.style.setProperty("display", visible ? (id === "auth-form" ? "grid" : "block") : "none", "important");
  }
  $("auth-submit").textContent = state.authMode === "signup" ? "Create account" : "Sign in";
  $("auth-switch").textContent = state.authMode === "signup" ? "Already have an account? Sign in" : "New to Lumen Maps? Create account";
  $("auth-password").autocomplete = state.authMode === "signup" ? "new-password" : "current-password";
}
function openAuthDialog() {
  $("auth-message").textContent = "";
  updateAuthDialog();
  $("auth-overlay").classList.remove("hidden");
}
function closeAuthDialog() {
  $("auth-overlay").classList.add("hidden");
}
async function syncSavedPlaces() {
  if (!state.supabase || !state.user || state.syncInProgress) return;
  state.syncInProgress = true;
  try {
    const { data: remote, error } = await state.supabase.from("lumen_maps_saved_places").select("id,place_name,display_name,latitude,longitude,created_at").order("created_at", { ascending: false });
    if (error) {
      toast("Your account is signed in, but saved places could not sync.");
      return;
    }
    const remoteNames = new Set((remote || []).map(place => place.display_name));
    const pending = state.saved.filter(place => !remoteNames.has(place.display_name));
    if (pending.length) {
      const rows = pending.map(place => ({
        user_id: state.user.id,
        place_name: place.name || "Saved place",
        display_name: place.display_name,
        latitude: Number(place.lat),
        longitude: Number(place.lon)
      }));
      const { error: insertError } = await state.supabase.from("lumen_maps_saved_places").insert(rows);
      if (insertError && insertError.code !== "23505") toast("Some saved places are still waiting to sync.");
    }
    const { data: latest, error: latestError } = await state.supabase.from("lumen_maps_saved_places").select("id,place_name,display_name,latitude,longitude,created_at").order("created_at", { ascending: false });
    const cloudRows = latestError ? remote || [] : latest || [];
    const cloudPlaces = cloudRows.map(place => ({
      name: place.place_name,
      display_name: place.display_name,
      lat: Number(place.latitude),
      lon: Number(place.longitude),
      cloudId: place.id
    }));
    const cloudNames = new Set(cloudPlaces.map(place => place.display_name));
    const localOnly = state.saved.filter(place => !cloudNames.has(place.display_name));
    state.saved = [...cloudPlaces, ...localOnly];
    persistSaved();
    renderSaved();
  } catch {
    toast("Saved places could not sync right now. Your device copy is safe.");
  } finally {
    state.syncInProgress = false;
  }
}
async function initializeAuth() {
  if (!window.supabase?.createClient) {
    loadSaved();
    updateProfileButton();
    return;
  }
  state.supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
  const { data, error } = await state.supabase.auth.getSession();
  if (!error) state.user = data.session?.user || null;
  loadSaved();
  updateProfileButton();
  state.supabase.auth.onAuthStateChange((event, session) => {
    state.user = session?.user || null;
    loadSaved();
    updateProfileButton();
    updateAuthDialog();
    if (state.user) Promise.resolve().then(syncSavedPlaces);
  });
  if (state.user) await syncSavedPlaces();
}
async function submitAuth(event) {
  event.preventDefault();
  if (!state.supabase) {
    $("auth-message").textContent = "Account services are temporarily unavailable. Please refresh and try again.";
    return;
  }
  const email = $("auth-email").value.trim();
  const password = $("auth-password").value;
  const submit = $("auth-submit");
  submit.disabled = true;
  $("auth-message").textContent = state.authMode === "signup" ? "Creating your account…" : "Signing you in…";
  try {
    const result = state.authMode === "signup"
      ? await state.supabase.auth.signUp({ email, password })
      : await state.supabase.auth.signInWithPassword({ email, password });
    if (result.error) throw result.error;
    if (state.authMode === "signup" && !result.data.session) {
      $("auth-message").textContent = "Check your email for a confirmation link, then return here to sign in.";
      return;
    }
    state.user = result.data.user || result.data.session?.user || null;
    loadSaved();
    updateProfileButton();
    updateAuthDialog();
    if (state.user) await syncSavedPlaces();
    $("auth-message").textContent = state.user ? "Your account is ready. Saved places will sync across devices." : "Account request completed.";
  } catch (error) {
    $("auth-message").textContent = error.message || "We could not complete that account request.";
  } finally {
    submit.disabled = false;
  }
}
async function signOut() {
  if (!state.supabase) return;
  const { error } = await state.supabase.auth.signOut();
  if (error) {
    $("auth-message").textContent = error.message || "Sign out failed.";
    return;
  }
  state.user = null;
  loadSaved();
  updateProfileButton();
  updateAuthDialog();
  closeAuthDialog();
  toast("You have signed out.");
}

function bindEvents() {
  $("search-input").addEventListener("input", event => {
    clearTimeout(state.searchTimer);
    const query = event.target.value.trim();
    if (query.length < 3) {
      $("search-results").classList.remove("visible");
      return;
    }
    state.searchTimer = setTimeout(() => searchPlaces(query), 550);
  });
  $("search-input").addEventListener("keydown", event => {
    if (event.key === "Enter") {
      const query = event.target.value.trim();
      if (query.length >= 2) searchPlaces(query);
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
  $("layers-button").addEventListener("click", toggleLayer);
  $("directions-from-place").addEventListener("click", () => openDirections(state.selected));
  $("save-place").addEventListener("click", saveSelected);
  $("preview-close").addEventListener("click", () => $("place-preview").classList.add("hidden"));
  $("close-directions").addEventListener("click", () => $("directions-card").classList.add("hidden"));
  $("route-button").addEventListener("click", calculateRoute);
  $("nearby-more").addEventListener("click", () => toast("Move the map to an area, then choose a nearby category."));
  $("world-card").addEventListener("click", () => state.map.flyTo({ center: [0, 20], zoom: 2.5, pitch: 0, bearing: 0, duration: 1200 }));
  $("open-sidebar").addEventListener("click", () => $("sidebar").classList.add("open"));
  $("close-sidebar").addEventListener("click", () => $("sidebar").classList.remove("open"));
  $("profile-button").addEventListener("click", openAuthDialog);
  $("auth-close").addEventListener("click", closeAuthDialog);
  $("auth-overlay").addEventListener("click", event => {
    if (event.target.id === "auth-overlay") closeAuthDialog();
  });
  $("auth-form").addEventListener("submit", submitAuth);
  $("auth-switch").addEventListener("click", () => {
    state.authMode = state.authMode === "signin" ? "signup" : "signin";
    $("auth-message").textContent = "";
    updateAuthDialog();
  });
  $("auth-signout").addEventListener("click", signOut);
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") closeAuthDialog();
  });
  document.querySelectorAll("[data-mode]").forEach(button => button.addEventListener("click", () => setMode(button.dataset.mode)));
  document.querySelectorAll("[data-category]").forEach(button => button.addEventListener("click", () => findNearby(button.dataset.category)));
}
document.addEventListener("DOMContentLoaded", async () => {
  bindEvents();
  await initializeAuth();
  initMap();
  window.addEventListener("resize", () => state.map?.resize());
});