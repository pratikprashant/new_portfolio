(() => {
  /*=============== SHARED ===============*/
  // "" = file:// , so local testing uses your own Flask server
  const IS_LOCAL = ["", "localhost", "127.0.0.1"].includes(location.hostname);
  const API_BASE = IS_LOCAL ? "http://127.0.0.1:5000" : "https://prashant-ml-api.onrender.com";
  const WAKE_MSG = "Server is waking up (free hosting). First request can take ~30s...";

  const $ = (id) => document.getElementById(id);

  // Create an element with an optional class and text
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };

  // Returns a function that writes text into `node` and toggles its error style
  const statusSetter = (node) => (text, isError = false) => {
    node.textContent = text;
    node.classList.toggle("is-error", isError);
  };

  // Wake the free Render server while the visitor is still on the page
  const warmUp = (path, options) => fetch(`${API_BASE}${path}`, options).catch(() => { });

  // Show the "server is waking up" note if a request takes longer than 4s
  const slowNotice = (setStatus) => setTimeout(() => setStatus(WAKE_MSG), 4000);

  // POST JSON and return the parsed reply. Throws on HTTP errors or { error }.
  async function postJSON(url, body) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) throw new Error(data.error || `Server error (${res.status})`);
    return data;
  }

  // fetch() throws a TypeError when the server cannot be reached at all
  const isOffline = (error) => error instanceof TypeError;

  // Set bar widths after they are on the page so the CSS transition animates
  const growBars = (container) =>
    setTimeout(() => {
      container.querySelectorAll(".hcr-bar__fill").forEach((fill) => {
        fill.style.width = fill.dataset.width;
      });
    }, 30);

  // Used by the phishing demo: icon + verdict + meter
  const stateSetter = ({ iconEl, fillEl, verdictEl, pctEl, classes }) => (cls, iconName, verdict, pct) => {
    [iconEl, fillEl].forEach((node) => {
      node.classList.remove(...classes);
      if (cls) node.classList.add(cls);
    });
    iconEl.innerHTML = `<i class='bx ${iconName}'></i>`;
    verdictEl.textContent = verdict;
    if (pct == null) {
      pctEl.textContent = "--";
      fillEl.style.width = "0";
    } else {
      pctEl.textContent = `${pct}%`;
      fillEl.style.width = `${pct}%`;
    }
  };

  /*=============== HEADER SHADOW ON SCROLL ===============*/
  const header = $("header");
  if (header) {
    window.addEventListener(
      "scroll",
      () => header.classList.toggle("scroll-header", window.scrollY >= 50),
      { passive: true }
    );
  }

  /*=============== LIGHT / DARK THEME ===============*/
  const themeButton = $("theme-button");

  if (themeButton) {
    const lightTheme = "light-theme";
    const iconTheme = "bx-sun";

    // Same storage keys and values as index.html, so the choice carries across pages
    const getCurrentTheme = () => (document.body.classList.contains(lightTheme) ? "dark" : "light");
    const getCurrentIcon = () => (themeButton.classList.contains(iconTheme) ? "bx bx-moon" : "bx bx-sun");

    const selectedTheme = localStorage.getItem("selected-theme");
    const selectedIcon = localStorage.getItem("selected-icon");

    if (selectedTheme) {
      document.body.classList.toggle(lightTheme, selectedTheme === "dark");
      themeButton.classList.toggle(iconTheme, selectedIcon === "bx bx-moon");
    }

    themeButton.addEventListener("click", () => {
      document.body.classList.toggle(lightTheme);
      themeButton.classList.toggle(iconTheme);
      localStorage.setItem("selected-theme", getCurrentTheme());
      localStorage.setItem("selected-icon", getCurrentIcon());
    });

    // The icon has role="button", so Enter and Space should work too
    themeButton.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        themeButton.click();
      }
    });
  }

  /*=============== HCR: CHARACTER RECOGNITION ===============*/
  (() => {
    const canvas = $("hcr-canvas");
    if (!canvas) return;

    const HCR_URL = `${API_BASE}/api/hcr_predict`;
    if (!IS_LOCAL) warmUp("", { mode: "no-cors" });

    const ctx = canvas.getContext("2d");
    const clearBtn = $("hcr-clear");
    const predictBtn = $("hcr-predict");
    const charEl = $("hcr-char");
    const confEl = $("hcr-conf");
    const barsEl = $("hcr-bars");
    const setStatus = statusSetter($("hcr-status"));

    let drawing = false;
    let hasInk = false;

    /* ---------- Board ---------- */
    function resetBoard() {
      // Black background, because the model expects white strokes on black
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.lineWidth = 20;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#fff";

      hasInk = false;
    }

    // The canvas is 320px internally but may be shown smaller on phones
    function getPos(event) {
      const rect = canvas.getBoundingClientRect();
      return {
        x: (event.clientX - rect.left) * (canvas.width / rect.width),
        y: (event.clientY - rect.top) * (canvas.height / rect.height),
      };
    }

    // Pointer events handle mouse, touch and stylus in one set of listeners
    canvas.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      drawing = true;
      hasInk = true;
      canvas.setPointerCapture(event.pointerId);

      const { x, y } = getPos(event);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 0.01, y); // a single tap leaves a dot
      ctx.stroke();
    });

    canvas.addEventListener("pointermove", (event) => {
      if (!drawing) return;
      const { x, y } = getPos(event);
      ctx.lineTo(x, y);
      ctx.stroke();
    });

    ["pointerup", "pointercancel"].forEach((type) =>
      canvas.addEventListener(type, () => {
        drawing = false;
      })
    );

    /* ---------- Result display ---------- */
    function resetResult() {
      charEl.textContent = "?";
      confEl.textContent = "--";
      barsEl.replaceChildren();
      setStatus("Draw something and press Predict.");
    }

    function makeBar(guess) {
      const row = el("div", "hcr-bar");
      const track = el("div", "hcr-bar__track");
      const fill = el("div", "hcr-bar__fill");
      fill.dataset.width = `${guess.confidence}%`;
      track.appendChild(fill);

      row.append(
        el("span", "hcr-bar__char", guess.character),
        track,
        el("span", "hcr-bar__pct", `${guess.confidence.toFixed(1)}%`)
      );
      return row;
    }

    function showResult(data) {
      charEl.textContent = data.character;
      confEl.textContent = `${data.confidence.toFixed(1)}%`;
      setStatus(
        data.confidence < 60
          ? "Not very sure. Try drawing bigger and clearer."
          : "Prediction complete."
      );
      barsEl.replaceChildren(...(data.top3 || []).map(makeBar));
      growBars(barsEl);
    }

    /* ---------- Buttons ---------- */
    clearBtn.addEventListener("click", () => {
      resetBoard();
      resetResult();
    });

    predictBtn.addEventListener("click", async () => {
      if (!hasInk) {
        setStatus("Draw a character first ✍️", true);
        return;
      }

      predictBtn.disabled = true;
      setStatus("🧠 Analyzing...");
      const slowTimer = slowNotice(setStatus);

      try {
        showResult(await postJSON(HCR_URL, { image: canvas.toDataURL("image/png") }));
      } catch (error) {
        console.error(error);
        setStatus(isOffline(error) ? "Could not reach the model server." : error.message, true);
      } finally {
        clearTimeout(slowTimer);
        predictBtn.disabled = false;
      }
    });

    resetBoard();
  })();

  /*=============== EARTHQUAKE RISK PREDICTION ===============*/
  (() => {
    const mapEl = $("eq-map");
    if (!mapEl || typeof L === "undefined") return;

    /*---------- Settings ----------*/
    const PREDICT_URL = `${API_BASE}/api/earthquake_predict`;
    const USGS_URL = "https://earthquake.usgs.gov/fdsnws/event/1/query";
    const NOMINATIM = "https://nominatim.openstreetmap.org";

    // Start loading the model as soon as the page opens
    warmUp("/api/earthquake_warmup");

    const NEPAL = { minLat: 26.0, maxLat: 30.5, minLon: 80.0, maxLon: 88.5 };
    const CENTER = [28.39, 84.12];
    const DEFAULT_MSG = "Type a place, type coordinates, or click the map. They fill each other in.";

    const LEVELS = {
      low: { cls: "eq-low", icon: "bx-check-shield", color: "#4ade80" },
      moderate: { cls: "eq-moderate", icon: "bx-error", color: "#facc15" },
      high: { cls: "eq-high", icon: "bx-error-alt", color: "#f87171" },
    };

    const FEATURE_LABELS = {
      latitude: "Latitude",
      longitude: "Longitude",
      depth: "Last quake depth",
      mag: "Last quake magnitude",
      days_since_last: "Days since last quake",
      rolling_mag_avg: "Recent avg magnitude",
      rolling_depth_avg: "Recent avg depth",
    };

    // Common places: found instantly, and they work even if the online lookup is blocked
    const PLACES = {
      "kathmandu": [27.7172, 85.3240], "pokhara": [28.2096, 83.9856],
      "lalitpur": [27.6588, 85.3247], "patan": [27.6588, 85.3247],
      "bhaktapur": [27.6710, 85.4298], "biratnagar": [26.4525, 87.2718],
      "birgunj": [27.0104, 84.8770], "bharatpur": [27.6833, 84.4333],
      "butwal": [27.7006, 83.4483], "dharan": [26.8065, 87.2846],
      "janakpur": [26.7288, 85.9260], "hetauda": [27.4287, 85.0322],
      "nepalgunj": [28.0500, 81.6167], "dhangadhi": [28.6833, 80.6000],
      "lumbini": [27.4833, 83.2760], "gorkha": [28.0000, 84.6333],
      "dhulikhel": [27.6195, 85.5380], "namche bazaar": [27.8069, 86.7140],
      "lukla": [27.6881, 86.7314], "jomsom": [28.7800, 83.7230],
    };

    /*---------- Elements ----------*/
    const form = $("eq-form");
    const placeEl = $("eq-place");
    const searchBtn = $("eq-search");
    const latEl = $("eq-latitude");
    const lonEl = $("eq-longitude");
    const predictBtn = $("eq-predict");

    const iconEl = $("eq-icon");
    const levelEl = $("eq-level");
    const fillEl = $("eq-meter-fill");
    const pctEl = $("eq-meter-pct");
    const statsEl = $("eq-stats");
    const barsEl = $("eq-bars");

    const bannerEl = $("eq-banner");
    const alertsListEl = $("eq-alerts-list");
    const alertsTimeEl = $("eq-alerts-time");

    const setMsg = statusSetter($("eq-msg"));
    const setStatus = statusSetter($("eq-status"));

    /*---------- Map ----------*/
    const isDark = () => !document.body.classList.contains("light-theme");

    const map = L.map(mapEl, {
      center: CENTER,
      zoom: 7,
      minZoom: 6,
      maxBounds: [[25.5, 79.5], [31, 89]],
      maxBoundsViscosity: 0.8,
    });

    const TILES = {
      dark: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
      light: "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png",
    };
    const tiles = L.tileLayer(isDark() ? TILES.dark : TILES.light, {
      maxZoom: 19,
      subdomains: "abcd",
      attribution: "&copy; OpenStreetMap contributors &copy; CARTO",
    }).addTo(map);

    // Swap the map style when the theme changes
    if (themeButton) {
      themeButton.addEventListener("click", () => {
        setTimeout(() => tiles.setUrl(isDark() ? TILES.dark : TILES.light), 0);
      });
    }

    const defaultIcon = new L.Icon.Default();
    const riskLayer = L.layerGroup().addTo(map);   // risk box
    const quakeLayer = L.layerGroup().addTo(map);  // recent quakes near the point
    const alertLayer = L.layerGroup().addTo(map);  // quake picked from the live list
    let marker = null;

    /*---------- State ----------*/
    let current = null;       // { lat, lon, inNepal }
    let placeDirty = false;   // place text typed but not searched yet
    let geoToken = 0;         // used to ignore out-of-date lookups
    let pendingGeo = Promise.resolve();
    let coordTimer = null;

    /*---------- Helpers ----------*/
    const inBox = (lat, lon) =>
      lat >= NEPAL.minLat && lat <= NEPAL.maxLat && lon >= NEPAL.minLon && lon <= NEPAL.maxLon;

    function parseCoord(value) {
      const n = parseFloat(String(value).trim().replace(",", "."));
      return Number.isFinite(n) ? n : null;
    }

    // A quake popup: bold magnitude followed by plain text
    function quakePopup(strongText, rest) {
      const popup = el("div");
      popup.append(el("strong", "", strongText), document.createTextNode(rest));
      return popup;
    }

    function resetResult() {
      iconEl.className = "hcr-output__char eq-output__icon";
      iconEl.innerHTML = "<i class='bx bx-pulse'></i>";
      levelEl.textContent = "--";
      setStatus("Pick a place on the map and press Predict.");
      fillEl.className = "eq-meter__fill";
      fillEl.style.width = "0";
      pctEl.textContent = "--";
      statsEl.replaceChildren();
      barsEl.replaceChildren();
      quakeLayer.clearLayers();
      riskLayer.clearLayers();
      if (marker) {
        marker.setIcon(defaultIcon);
        marker.unbindPopup();
      }
    }

    /*---------- Name from coordinates (reverse lookup) ----------*/
    async function reverseGeocode(lat, lon) {
      const token = ++geoToken;
      setMsg("Looking up the place name...");

      try {
        const params = new URLSearchParams({
          lat: lat.toFixed(5),
          lon: lon.toFixed(5),
          format: "jsonv2",
          zoom: "12",
          addressdetails: "1",
          "accept-language": "en",
        });
        const res = await fetch(`${NOMINATIM}/reverse?${params}`);
        const data = await res.json();
        if (token !== geoToken) return; // a newer choice replaced this one

        const a = data.address || {};

        if (a.country_code && a.country_code !== "np") {
          if (current) current.inNepal = false;
          placeEl.value = "";
          setMsg("That point is outside Nepal. Pick a place inside the country.", true);
          return;
        }

        const name = a.city || a.town || a.village || a.municipality || a.hamlet || a.suburb || a.county || "";
        const region = a.state_district || a.state || "";
        const label = [name, region].filter(Boolean).join(", ");

        placeEl.value = label;
        placeDirty = false;
        setMsg(label ? `Selected ${lat.toFixed(4)}, ${lon.toFixed(4)}` : "No place name here, but the coordinates still work.");
      } catch (error) {
        console.error(error);
        if (token === geoToken) setMsg("Could not look up the place name. The coordinates still work.");
      }
    }

    /*---------- Choosing a location ----------*/
    // write:  put the numbers into the lat/lon boxes
    // lookup: find the place name for these numbers
    function applyCoords(lat, lon, { fly = false, write = true, lookup = true } = {}) {
      geoToken++; // cancel any older lookup

      if (!inBox(lat, lon)) {
        current = null;
        setMsg("Coordinates must be inside Nepal (latitude 26 to 30.5, longitude 80 to 88.5).", true);
        return false;
      }

      current = { lat, lon, inNepal: true };

      if (write) {
        latEl.value = lat.toFixed(4);
        lonEl.value = lon.toFixed(4);
      }

      if (marker) {
        marker.setLatLng([lat, lon]);
        marker.setIcon(defaultIcon);
        marker.unbindPopup();
      } else {
        marker = L.marker([lat, lon]).addTo(map);
      }

      quakeLayer.clearLayers();
      riskLayer.clearLayers();

      if (fly) map.flyTo([lat, lon], Math.max(map.getZoom(), 9));

      pendingGeo = lookup ? reverseGeocode(lat, lon) : Promise.resolve();
      return true;
    }

    // 1) click on the map
    map.on("click", (e) => {
      const p = e.latlng.wrap();
      applyCoords(p.lat, p.lng);
    });

    // 2) type a place name
    async function searchPlace() {
      const q = placeEl.value.trim();
      if (!q) {
        setMsg("Type a place name first.", true);
        return false;
      }

      searchBtn.disabled = true;
      setMsg("Searching...");

      try {
        // built-in list first
        const known = PLACES[q.toLowerCase().replace(/,.*$/, "").trim()];
        if (known) {
          applyCoords(known[0], known[1], { fly: true, lookup: false });
          placeDirty = false;
          setMsg(`Found: ${q}`);
          return true;
        }

        // then online lookup (OpenStreetMap), with an 8 second limit
        const params = new URLSearchParams({
          q, format: "json", limit: "1", countrycodes: "np", "accept-language": "en",
        });
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        let res;
        try {
          res = await fetch(`${NOMINATIM}/search?${params}`, { signal: controller.signal });
        } finally {
          clearTimeout(timer);
        }
        if (!res.ok) throw new Error(`Lookup service responded ${res.status}`);

        const list = await res.json();
        if (!list.length) {
          setMsg(`Could not find "${q}" in Nepal. Try a bigger nearby town.`, true);
          return false;
        }

        const p = list[0];
        applyCoords(parseFloat(p.lat), parseFloat(p.lon), { fly: true, lookup: false });
        placeDirty = false;
        setMsg(`Found: ${p.display_name.split(",").slice(0, 2).join(",")}`);
        return true;
      } catch (error) {
        console.error("[earthquake] search failed:", error);
        setMsg("Online place lookup failed. Try a bigger city, type coordinates, or click the map.", true);
        return false;
      } finally {
        searchBtn.disabled = false;
      }
    }

    searchBtn.addEventListener("click", searchPlace);

    placeEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault(); // search, don't submit the form
        searchPlace();
      }
    });

    placeEl.addEventListener("input", () => {
      placeDirty = true;
    });

    // 3) type coordinates (applies after you stop typing for a moment)
    function applyTypedCoords() {
      const lat = parseCoord(latEl.value);
      const lon = parseCoord(lonEl.value);

      if (lat === null || lon === null) {
        if (latEl.value.trim() || lonEl.value.trim()) {
          setMsg("Enter both latitude and longitude as numbers.");
        }
        return;
      }

      // Already showing these coordinates
      if (current && Math.abs(current.lat - lat) <= 0.0001 && Math.abs(current.lon - lon) <= 0.0001) return;

      applyCoords(lat, lon, { fly: true, write: false });
    }

    [latEl, lonEl].forEach((input) => {
      input.addEventListener("input", () => {
        placeDirty = false; // the numbers are now the source of truth
        clearTimeout(coordTimer);
        coordTimer = setTimeout(applyTypedCoords, 800);
      });

      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          clearTimeout(coordTimer);
          applyTypedCoords();
        }
      });
    });

    /*---------- Showing the result ----------*/
    function makeStat(value, label) {
      const box = el("div", "eq-stat");
      box.append(el("strong", "", value), el("span", "", label));
      return box;
    }

    function makeBar(factor, maxAbs) {
      const row = el("div", "hcr-bar");
      const track = el("div", "hcr-bar__track");
      const fill = el("div", "hcr-bar__fill " + (factor.impact >= 0 ? "is-up" : "is-down"));
      fill.dataset.width = `${(Math.abs(factor.impact) / maxAbs) * 100}%`;
      track.appendChild(fill);

      row.append(
        el("span", "hcr-bar__char", FEATURE_LABELS[factor.feature] || factor.feature),
        track,
        el("span", "hcr-bar__pct", (factor.impact >= 0 ? "+" : "") + factor.impact.toFixed(2))
      );
      return row;
    }

    // Colored pin + dashed box showing the area the model looked at
    function drawRisk(data, level) {
      const { lat, lon } = current;

      riskLayer.clearLayers();
      const box = L.rectangle([[lat - 1, lon - 1], [lat + 1, lon + 1]], {
        color: level.color,
        weight: 2,
        dashArray: "6 6",
        fillColor: level.color,
        fillOpacity: 0.12,
        interactive: false,
      }).addTo(riskLayer);

      marker.setIcon(
        L.divIcon({
          className: "",
          html: `<div class="eq-pin eq-pin--${data.level}">${data.risk_score}</div>`,
          iconSize: [40, 40],
          iconAnchor: [20, 20],
        })
      );
      marker.bindPopup(quakePopup(`Risk ${data.risk_score}/100`, ` · ${data.label}`));

      map.fitBounds(box.getBounds(), { padding: [20, 20] });
    }

    function showResult(data) {
      const level = LEVELS[data.level] || LEVELS.low;

      iconEl.className = `hcr-output__char eq-output__icon ${level.cls}`;
      iconEl.innerHTML = `<i class='bx ${level.icon}'></i>`;
      levelEl.textContent = data.label;
      setStatus(data.advice);

      fillEl.className = `eq-meter__fill ${level.cls}`;
      fillEl.style.width = `${data.risk_score}%`;
      pctEl.textContent = data.risk_score;

      statsEl.replaceChildren(
        makeStat(data.nearby_count === 0 ? "60+" : data.days_since_last, "days since last quake nearby"),
        makeStat(data.rolling_mag.toFixed(1), "avg magnitude, last 5"),
        makeStat(data.nearby_count, "quakes within ~110 km (60 days)")
      );

      const top = (data.factors || []).slice(0, 5);
      const maxAbs = Math.max(0.0001, ...top.map((f) => Math.abs(f.impact)));
      barsEl.replaceChildren(...top.map((f) => makeBar(f, maxAbs)));
      growBars(barsEl);

      drawRisk(data, level);

      // Recent nearby earthquakes
      quakeLayer.clearLayers();
      (data.recent || []).forEach((q) => {
        L.circleMarker([q.lat, q.lon], {
          radius: Math.max(5, q.mag * 2.5),
          color: "#f87171",
          fillColor: "#f87171",
          fillOpacity: 0.35,
          weight: 1,
        })
          .bindPopup(quakePopup(`M${q.mag}`, ` ${q.place} (depth ${q.depth} km)`))
          .addTo(quakeLayer);
      });

      // Bring the result into view
      document.querySelector(".eq-output").scrollIntoView({ behavior: "smooth", block: "start" });
    }

    /*---------- Predict ----------*/
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      clearTimeout(coordTimer);
      predictBtn.disabled = true;

      try {
        // A place name was typed but not searched yet: search it first
        if (placeDirty && placeEl.value.trim()) {
          setStatus("Looking up the place...");
          if (!(await searchPlace())) {
            setStatus("Could not find that place. Check the spelling or click the map.", true);
            return;
          }
        }

        // Coordinates typed but not applied yet
        const lat = parseCoord(latEl.value);
        const lon = parseCoord(lonEl.value);
        if (lat !== null && lon !== null && (!current || current.lat !== lat || current.lon !== lon)) {
          if (!applyCoords(lat, lon, { fly: true, write: false })) {
            setStatus("Those coordinates are outside Nepal.", true);
            return;
          }
        }

        if (!current) {
          setStatus("Enter a place name or coordinates first.", true);
          return;
        }

        await pendingGeo; // wait for the "is this Nepal?" check
        if (!current.inNepal) {
          setStatus("That point is outside Nepal. Pick a place inside the country.", true);
          return;
        }

        setStatus("Fetching live USGS data and running the model...");
        const slowTimer = slowNotice(setStatus);

        try {
          showResult(await postJSON(PREDICT_URL, { latitude: current.lat, longitude: current.lon }));
        } finally {
          clearTimeout(slowTimer);
        }
      } catch (error) {
        console.error(error);
        setStatus(isOffline(error) ? "Could not reach the model server." : error.message, true);
      } finally {
        predictBtn.disabled = false;
      }
    });

    /*---------- Reset ----------*/
    form.addEventListener("reset", () => {
      // wait one tick so the browser clears the inputs first
      setTimeout(() => {
        geoToken++;
        current = null;
        placeDirty = false;
        if (marker) {
          map.removeLayer(marker);
          marker = null;
        }
        setMsg(DEFAULT_MSG);
        resetResult();
        map.setView(CENTER, 7);
      }, 0);
    });

    /*---------- LIVE ALERTS (USGS) ----------*/
    function timeAgo(ms) {
      const mins = Math.round((Date.now() - ms) / 60000);
      if (mins < 1) return "just now";
      if (mins < 60) return `${mins} min ago`;
      const hours = Math.round(mins / 60);
      if (hours < 24) return `${hours} h ago`;
      return `${Math.round(hours / 24)} d ago`;
    }

    const magClass = (m) => (m >= 5 ? "eq-high" : m >= 4 ? "eq-moderate" : "eq-low");

    function showAlertOnMap(q) {
      alertLayer.clearLayers();

      const circle = L.circleMarker([q.lat, q.lon], {
        radius: Math.max(8, q.mag * 3),
        color: "#f87171",
        fillColor: "#f87171",
        fillOpacity: 0.35,
        weight: 2,
      })
        .bindPopup(quakePopup(`M${q.mag.toFixed(1)}`, ` ${q.place} · ${timeAgo(q.time)}`))
        .addTo(alertLayer);

      map.flyTo([q.lat, q.lon], Math.max(map.getZoom(), 8));
      circle.openPopup();
      mapEl.scrollIntoView({ behavior: "smooth", block: "center" });
    }

    function renderAlerts(features) {
      const quakes = features
        .filter((f) => f.properties.mag != null)
        .map((f) => ({
          mag: Number(f.properties.mag),
          place: f.properties.place || "Unknown location",
          time: f.properties.time,
          lon: f.geometry.coordinates[0],
          lat: f.geometry.coordinates[1],
          depth: f.geometry.coordinates[2],
        }));

      // Banner: any M4.5+ in the last 24 hours?
      const strong = quakes.find((q) => q.mag >= 4.5 && Date.now() - q.time < 864e5);
      bannerEl.hidden = false;
      if (strong) {
        bannerEl.className = "eq-banner is-alert";
        bannerEl.textContent = `Alert: M${strong.mag.toFixed(1)} earthquake, ${strong.place}, ${timeAgo(strong.time)}.`;
      } else {
        bannerEl.className = "eq-banner is-calm";
        bannerEl.textContent = "No M4.5+ earthquakes in the Nepal region in the last 24 hours.";
      }

      alertsListEl.replaceChildren();

      if (!quakes.length) {
        alertsListEl.appendChild(el("li", "hcr-hint", "No earthquakes of magnitude 2.5+ in the last 7 days."));
        return;
      }

      quakes.forEach((q) => {
        const li = el("li");
        const btn = el("button", "eq-alert");
        btn.type = "button";

        const body = el("div");
        body.append(
          el("span", "eq-alert__place", q.place),
          el("span", "eq-alert__meta", `${timeAgo(q.time)} · depth ${Math.round(q.depth)} km`)
        );

        btn.append(el("span", `eq-alert__mag ${magClass(q.mag)}`, q.mag.toFixed(1)), body);
        btn.addEventListener("click", () => showAlertOnMap(q));
        li.appendChild(btn);
        alertsListEl.appendChild(li);
      });
    }

    async function loadAlerts() {
      const params = new URLSearchParams({
        format: "geojson",
        minlatitude: NEPAL.minLat,
        maxlatitude: NEPAL.maxLat,
        minlongitude: NEPAL.minLon,
        maxlongitude: NEPAL.maxLon,
        minmagnitude: "2.5",
        orderby: "time",
        limit: "15",
        starttime: new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 19),
      });

      try {
        const res = await fetch(`${USGS_URL}?${params}`);
        if (!res.ok) throw new Error(`USGS responded ${res.status}`);
        const json = await res.json();
        renderAlerts(json.features || []);
        alertsTimeEl.textContent =
          "Updated " + new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      } catch (error) {
        console.error(error);
        alertsTimeEl.textContent = "Could not load live data";
      }
    }

    loadAlerts();
    setInterval(() => {
      if (!document.hidden) loadAlerts(); // don't poll while the tab is hidden
    }, 60000);

    /*---------- Start ----------*/
    setMsg(DEFAULT_MSG);
    resetResult();
  })();

  /*=============== RAG ASSISTANT DEMO ===============*/
  (() => {
    const form = $("rag-form");
    if (!form) return;

    // POST { question }  ->  { answer, sources: [{ title, text, score }] }
    const API_URL = `${API_BASE}/api/rag_error`;
    warmUp("/api/rag_error_warmup");

    const inputEl = $("rag-input");
    const sendBtn = $("rag-send");
    const messagesEl = $("rag-messages");
    const suggestionsEl = $("rag-suggestions");
    const clearBtn = $("rag-clear");
    const sourcesEl = $("rag-sources");
    const stepEls = document.querySelectorAll(".rag-step");
    const setStatus = statusSetter($("rag-status"));

    const INTRO = messagesEl.innerHTML;
    const DEFAULT_STATUS = "Ask something to see the retrieved sources.";
    const STEPS = ["embed", "retrieve", "generate"];

    let busy = false;
    let stepTimer = null;

    /*=============== HELPERS ===============*/
    const scrollDown = () => {
      messagesEl.scrollTop = messagesEl.scrollHeight;
    };

    // textContent: never inject model output as HTML
    const addMessage = (text, type, isError = false) => {
      const div = el("div", type === "user" ? "user-message" : "bot-message", text);
      if (isError) div.classList.add("is-error");
      messagesEl.appendChild(div);
      scrollDown();
      return div;
    };

    const addTyping = () => {
      const div = el("div", "bot-message bot-message--typing");
      div.innerHTML = "<span></span><span></span><span></span>";
      messagesEl.appendChild(div);
      scrollDown();
      return div;
    };

    /*=============== PIPELINE ANIMATION ===============*/
    // The steps light up in sequence while waiting, and all turn done on response
    const setSteps = (activeIndex, allDone = false) => {
      stepEls.forEach((step) => {
        const i = STEPS.indexOf(step.dataset.step);
        step.classList.toggle("is-done", allDone || i < activeIndex);
        step.classList.toggle("is-active", !allDone && i === activeIndex);
      });
    };

    const startSteps = () => {
      let i = 0;
      setSteps(i);
      stepTimer = setInterval(() => {
        i = Math.min(i + 1, STEPS.length - 1);
        setSteps(i);
      }, 900);
    };

    const stopSteps = (success) => {
      clearInterval(stepTimer);
      if (success) setSteps(STEPS.length, true);
      else stepEls.forEach((step) => step.classList.remove("is-active", "is-done"));
    };

    /*=============== SOURCES ===============*/
    const renderSources = (sources) => {
      sourcesEl.replaceChildren();
      if (!sources || !sources.length) {
        setStatus("No sources were returned for this answer.");
        return;
      }
      setStatus(`Retrieved ${sources.length} passage${sources.length > 1 ? "s" : ""}.`);

      sources.forEach((s) => {
        const card = el("div", "rag-source");
        const head = el("div", "rag-source__head");
        head.appendChild(el("span", "rag-source__title", s.title || "Source"));

        if (typeof s.score === "number") {
          head.appendChild(el("span", "rag-source__score", s.score.toFixed(2)));
        }

        const raw = s.text || "";
        card.append(head, el("p", "rag-source__text", raw.length > 240 ? raw.slice(0, 240).trim() + "…" : raw));
        sourcesEl.appendChild(card);
      });
    };

    /*=============== ASK ===============*/
    const ask = async (question) => {
      if (busy) return;
      const q = question.trim();
      if (!q) return;

      busy = true;
      sendBtn.disabled = true;
      inputEl.value = "";
      suggestionsEl.classList.add("is-hidden");

      addMessage(q, "user");
      const typing = addTyping();
      sourcesEl.replaceChildren();
      setStatus("Working on it...");
      startSteps();

      const slowTimer = slowNotice(setStatus);

      try {
        const data = await postJSON(API_URL, { question: q });

        typing.remove();
        addMessage((data.answer ?? data.response) || "I couldn't find an answer to that.", "bot");
        stopSteps(true);
        renderSources(data.sources ?? []);

        if (data.mode === "retrieval-only") {
          setStatus("AI writer unavailable, showing the best matching record.");
        }
      } catch (err) {
        console.error(err);
        typing.remove();
        addMessage(
          isOffline(err)
            ? "I couldn't reach the assistant. The server may be waking up, so try again in a moment."
            : err.message,
          "bot",
          true
        );
        stopSteps(false);
        setStatus("Request failed.", true);
      } finally {
        clearTimeout(slowTimer);
        busy = false;
        sendBtn.disabled = false;
        inputEl.focus();
      }
    };

    /*=============== EVENTS ===============*/
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      ask(inputEl.value);
    });

    suggestionsEl.querySelectorAll("button").forEach((btn) => {
      btn.addEventListener("click", () => ask(btn.dataset.q));
    });

    clearBtn.addEventListener("click", () => {
      if (busy) return;
      messagesEl.innerHTML = INTRO;
      sourcesEl.replaceChildren();
      suggestionsEl.classList.remove("is-hidden");
      stopSteps(false);
      setStatus(DEFAULT_STATUS);
    });
  })();

  /*=============== PHISHING URL DETECTION DEMO ===============*/
  (() => {
    const form = $("ph-form");
    if (!form) return;

    const API_URL = `${API_BASE}/api/phishing`;
    warmUp("/api/phishing_warmup");

    const urlEl = $("ph-url");
    const analyzeBtn = $("ph-analyze");
    const clearBtn = $("ph-clear");
    const examplesEl = $("ph-examples");
    const outputEl = document.querySelector(".ph-output");

    const statusEl = $("ph-status");
    const formatEl = $("ph-format");
    const domainEl = $("ph-domain");
    const formatLabelEl = $("ph-format-label");
    const setStatus = statusSetter(statusEl);

    const STATE_CLASSES = ["ph-ok", "ph-warn", "ph-bad"];
    const setState = stateSetter({
      iconEl: $("ph-icon"),
      fillEl: $("ph-meter-fill"),
      verdictEl: $("ph-verdict"),
      pctEl: $("ph-meter-pct"),
      classes: STATE_CLASSES,
    });

    const ICONS = {
      ok: "bx-check-circle",
      warn: "bx-error",
      bad: "bx-x-circle",
      info: "bx-info-circle",
    };

    const SHORTENERS = [
      "bit.ly", "tinyurl.com", "t.co", "goo.gl", "ow.ly", "is.gd",
      "buff.ly", "rebrand.ly", "cutt.ly", "shorturl.at",
    ];
    const KEYWORDS = [
      "login", "signin", "verify", "secure", "account", "update", "confirm",
      "banking", "password", "wallet", "billing", "support", "suspend", "invoice",
    ];

    /*=============== FORMAT ANALYSIS (runs in the browser) ===============*/
    const analyzeFormat = (raw) => {
      const checks = [];
      const add = (status, label, detail) => checks.push({ status, label, detail });
      const invalid = (detail) => {
        add("bad", "Link is not well-formed", detail);
        return { valid: false, checks };
      };

      if (/\s/.test(raw)) return invalid("It contains spaces, which a real link never does.");

      const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw);
      let parsed;
      try {
        parsed = new URL(hasScheme ? raw : "http://" + raw);
      } catch {
        return invalid("This can't be read as a web address.");
      }

      if (!["http:", "https:"].includes(parsed.protocol)) {
        return invalid(`It starts with "${parsed.protocol}" instead of http or https.`);
      }

      const host = parsed.hostname.toLowerCase();
      const isIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith("[");
      const labels = host.split(".");

      if (!isIp && labels.length < 2) return invalid(`"${host}" is not a full domain name.`);

      add(
        "ok",
        "Link is well-formed",
        hasScheme
          ? "The address can be read correctly."
          : "You didn't type http:// or https://, so we assumed http. That is not a warning sign."
      );

      // Protocol (only judged when the visitor typed one)
      if (hasScheme) {
        if (parsed.protocol === "https:") {
          add("ok", "Uses HTTPS", "The connection is encrypted. Phishing sites can use HTTPS too, so this alone proves little.");
        } else {
          add("warn", "Uses plain HTTP", "Not encrypted. Real login pages almost always use HTTPS.");
        }
      }

      // IP address instead of a name
      if (isIp) add("bad", "Uses an IP address", "Real sites use names like example.com, not numbers.");
      else add("ok", "Normal domain name", `The domain is ${host}.`);

      // @ trick
      if (raw.includes("@") || parsed.username) {
        add("bad", "Contains an @ symbol", "Browsers ignore everything before @, so it can hide the real destination.");
      } else {
        add("ok", "No @ trick", "Nothing in the link hides the real destination.");
      }

      // Length
      const len = raw.length;
      if (len > 100) add("bad", "Very long link", `${len} characters. Long links can bury the real domain.`);
      else if (len > 75) add("warn", "Long link", `${len} characters. Check the domain carefully.`);
      else add("ok", "Reasonable length", `${len} characters.`);

      // Subdomains
      if (!isIp) {
        const subs = Math.max(0, labels.length - 2);
        if (subs >= 3) add("bad", "Many subdomains", `${subs} levels. Attackers stack them to fake a brand, like paypal.com.evil.net.`);
        else if (subs === 2) add("warn", "Two subdomains", "Check that the last two parts of the domain are the brand you expect.");
        else if (subs === 1) add("ok", "One subdomain", "For example mail.example.com. This is normal.");
        else add("ok", "No extra subdomains", "Just the main domain.");
      }

      // Hyphens
      const hyphens = (host.match(/-/g) || []).length;
      if (hyphens >= 3) add("bad", "Many hyphens in the domain", `${hyphens} hyphens. Fake domains often chain words like secure-login-update.`);
      else if (hyphens === 2) add("warn", "Two hyphens in the domain", "A mild hint. Real brands rarely need them.");
      else add("ok", "Few hyphens", hyphens ? "Only one hyphen." : "No hyphens in the domain.");

      // Look-alike characters
      if (host.includes("xn--")) {
        add("bad", "Look-alike characters", "The domain uses special characters that can imitate real letters.");
      }

      // Shorteners
      if (SHORTENERS.some((s) => host === s || host.endsWith("." + s))) {
        add("warn", "URL shortener", "The real destination is hidden behind this short link.");
      }

      // Keywords
      const hay = (host + parsed.pathname + parsed.search).toLowerCase();
      const found = KEYWORDS.filter((k) => hay.includes(k));
      if (found.length >= 2) add("bad", "Pressure words", `Contains: ${found.join(", ")}. Common in phishing, though real sites use them too.`);
      else if (found.length === 1) add("warn", "Pressure word", `Contains "${found[0]}". Only a hint, since real sites use it too.`);
      else add("ok", "No pressure words", "No words like login, verify or secure.");

      // Redirect trick
      if (parsed.pathname.includes("//")) add("warn", "Double slash in the path", "Can be a redirect trick.");

      return { valid: true, host, checks };
    };

    /*=============== RENDER HELPERS ===============*/
    const ORDER = { bad: 0, warn: 1, info: 2, ok: 3 };

    const renderChecks = (listEl, checks) => {
      listEl.replaceChildren();
      if (!checks.length) {
        listEl.appendChild(el("li", "ph-checks__empty", "No data."));
        return;
      }

      [...checks].sort((a, b) => ORDER[a.status] - ORDER[b.status]).forEach(({ status, label, detail }) => {
        const li = el("li", "ph-check");
        const body = el("div");
        body.append(el("span", "ph-check__label", label), el("span", "ph-check__detail", detail || ""));
        li.append(el("i", `bx ${ICONS[status]} ph-${status}`), body);
        listEl.appendChild(li);
      });
    };

    const resetOutput = () => {
      setState(null, "bx-shield-quarter", "--", null);
      setStatus("Enter a URL and press Analyze.");
      formatEl.replaceChildren();
      domainEl.replaceChildren();
    };

    /*=============== MODEL RESPONSE ===============*/
    const parseResponse = (data) => {
      const verdictText = String(data.verdict ?? data.prediction ?? "").toLowerCase();
      const isPhish = /phish|malicious|bad|^1$/.test(verdictText);

      let p = data.phishing_probability;
      if (typeof p !== "number" && typeof data.probability === "number") {
        p = isPhish ? data.probability : 1 - data.probability;
      }
      if (typeof p !== "number") p = isPhish ? 1 : 0;

      return { p, domain: data.domain ?? null };
    };

    const domainChecks = (domain) => {
      if (!domain) return [];
      const checks = [];

      if (domain.resolves === true) {
        // show a short IPv4 address as the example, not the long IPv6 one
        const ips = Array.isArray(domain.ips)
          ? [...domain.ips].sort((a, b) => a.includes(":") - b.includes(":"))
          : [];
        const example = ips[0] ? ` (for example ${ips[0]})` : "";
        checks.push({
          status: "ok",
          label: "Domain name exists",
          detail: `This name points to a real server${example}. It proves the name is set up, not that the site is trustworthy.`,
        });
      } else if (domain.resolves === false) {
        checks.push({
          status: "warn",
          label: "Domain name not found",
          detail: "This name doesn't point to any server. It may be a typo, or a throwaway name that was already taken down.",
        });
      } else {
        checks.push({
          status: "info",
          label: "Domain lookup unavailable",
          detail: "We couldn't check this name right now.",
        });
      }

      if (typeof domain.age_days === "number") {
        const d = domain.age_days;
        const text = d >= 365 ? `${(d / 365).toFixed(1)} years old` : `${d} day${d === 1 ? "" : "s"} old`;
        if (d < 30) checks.push({ status: "bad", label: "Very new domain", detail: `${text}. Very new domains are a common phishing sign.` });
        else if (d < 180) checks.push({ status: "warn", label: "Fairly new domain", detail: `${text}. Established sites are usually older.` });
        else checks.push({ status: "ok", label: "Established domain", detail: `${text}. Phishing sites are often only days or weeks old.` });
      } else if (domain.resolves !== false) {
        checks.push({
          status: "info",
          label: "Domain age unknown",
          detail: "Some domain types (like .np) don't publish a registration date, so this is not a warning.",
        });
      }

      return checks;
    };

    /*=============== SUBMIT ===============*/
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const raw = urlEl.value.trim();

      if (!raw) {
        setStatus("Enter a URL first.", true);
        return;
      }

      outputEl?.scrollTo(0, 0); // the results panel can scroll, so start at the top

      // Step 1: instant format check
      const format = analyzeFormat(raw);
      renderChecks(formatEl, format.checks);
      const passed = format.checks.filter((c) => c.status === "ok").length;
      formatLabelEl.textContent = `URL format checks · ${passed} of ${format.checks.length} passed`;
      domainEl.replaceChildren();

      if (!format.valid) {
        setState("ph-bad", "bx-x-circle", "Invalid URL", null);
        setStatus("That doesn't look like a valid URL, so it wasn't sent to the model.", true);
        return;
      }

      // Step 2: model + domain checks on the backend
      analyzeBtn.disabled = true;
      setState(null, "bx-loader-alt bx-spin", "Analyzing...", null);
      setStatus("Running the model and domain checks...");
      const slowTimer = slowNotice(setStatus);

      try {
        const data = await postJSON(API_URL, { url: raw });
        const { p, domain } = parseResponse(data);
        const pct = Math.round(p * 1000) / 10;
        const dChecks = domainChecks(domain);

        // "Healthy": no failed or warned format checks, the domain exists,
        // and it has been registered for at least a year
        const formatClean = format.checks.every((c) => c.status === "ok" || c.status === "info");
        const domainHealthy =
          domain && domain.resolves === true &&
          typeof domain.age_days === "number" && domain.age_days >= 365;
        const healthy = formatClean && domainHealthy;

        // A very new domain is worth flagging even if the model likes the text
        const veryNew = domain && typeof domain.age_days === "number" && domain.age_days < 30;

        if (p >= 0.4 && healthy) {
          setState("ph-warn", "bx-error", "Mixed signals", pct);
          setStatus(
            "The model dislikes the link's text, but every format and domain check looks healthy. " +
            "The model reads only the text, so it can be wrong about well-known sites. Check the address carefully."
          );
        } else if (p >= 0.7) {
          setState("ph-bad", "bx-error-circle", "Likely phishing", pct);
          setStatus("Do not enter any personal information on this site.");
        } else if (p >= 0.4 || veryNew) {
          setState("ph-warn", "bx-error", "Suspicious", pct);
          setStatus(
            veryNew && p < 0.4
              ? "The link's text looks fine, but the domain was registered very recently."
              : "Some signs of phishing. Be careful with this link."
          );
        } else {
          setState("ph-ok", "bx-check-shield", "Looks safe", pct);
          setStatus("No strong phishing signs found. No tool is perfect, so stay alert.");
        }

        renderChecks(domainEl, dChecks);
      } catch (err) {
        console.error(err);
        const offline = isOffline(err);
        setState(null, "bx-wifi-off", offline ? "Model offline" : "Error", null);
        setStatus(
          offline ? "Couldn't reach the model. Only the format checks below are available." : err.message,
          true
        );
        renderChecks(domainEl, []);
      } finally {
        clearTimeout(slowTimer);
        analyzeBtn.disabled = false;
      }
    });

    clearBtn.addEventListener("click", () => {
      urlEl.value = "";
      resetOutput();
      formatLabelEl.textContent = "URL format checks";
      urlEl.focus();
    });

    examplesEl.querySelectorAll("button").forEach((btn) => {
      btn.addEventListener("click", () => {
        urlEl.value = btn.dataset.url;
        form.requestSubmit();
      });
    });
  })();
})();