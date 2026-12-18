import {
  APP_CONFIG,
  MAP_METRICS,
  formatMetricValue,
  getMetricFieldKey,
  interpolateColor,
} from "./config.js?v=6";
import { getDailyValue } from "./api.js?v=6";

// Directional label offsets (dx, dy in px from GPS anchor) so clustered beacons never collide
const BEACON_OFFSETS = {
  ST_B008: [0, -34],
  ST_B048: [-62, -16],
  ST_B021: [-56, 22],
  ST_B002: [64, 14],
  ST_B022: [-48, -22],
  ST_B030: [50, 18],
  ST_B075: [42, -26],
  ST_B029: [-50, -18],
  ST_B025: [-44, 24],
  ST_B034: [0, -26],
  ST_B033: [44, 20],
  ST_B051: [-48, 22],
};

export class SensorMap {
  constructor(containerId, stations, onSelectStation, onOpenAuthor = null) {
    this.containerId = containerId;
    this.stations = stations;
    this.onSelectStation = onSelectStation;
    this.onOpenAuthor = onOpenAuthor;
    this.markers = new Map();
    this.bounds = null;
    this.map = null;

    this.init();
  }

  init() {
    this.map = L.map(this.containerId, {
      center: APP_CONFIG.DEFAULT_CENTER,
      zoom: APP_CONFIG.DEFAULT_ZOOM,
      zoomControl: false,
    });

    this.map.attributionControl.setPrefix(
      '<button type="button" class="map-author-link" id="mapAuthorBtn" title="Készítő és elérhetőség">Készítette: Deák Tamás</button> · <a href="https://leafletjs.com" target="_blank" rel="noopener noreferrer">Leaflet</a>'
    );
    const attrContainer = this.map.attributionControl.getContainer();
    attrContainer?.addEventListener(
      "click",
      (ev) => {
        const btn = ev.target?.closest?.("#mapAuthorBtn");
        if (!btn) return;
        ev.preventDefault();
        ev.stopPropagation();
        this.onOpenAuthor?.();
      },
      true
    );

    const esriSat = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      {
        maxZoom: 19,
        attribution: "Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics",
      }
    );

    const esriLabels = L.tileLayer(
      "https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
      {
        maxZoom: 19,
        attribution: "&copy; Esri",
        pane: "overlayPane",
      }
    );

    const osm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    });

    const topo = L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", {
      maxZoom: 17,
      attribution:
        'Map data: &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, SRTM | Style: &copy; <a href="https://opentopomap.org">OpenTopoMap</a>',
    });

    const satWithLabels = L.layerGroup([esriSat, esriLabels]).addTo(this.map);

    L.control.zoom({ position: "topright" }).addTo(this.map);

    L.control
      .layers(
        {
          "Műholdkép (Esri)": satWithLabels,
          "Műhold (tiszta)": esriSat,
          OpenStreetMap: osm,
          "Domborzati (Topo)": topo,
        },
        null,
        { position: "topright" }
      )
      .addTo(this.map);

    const latLngs = [];
    for (const st of this.stations) {
      const ll = [st.lat, st.lng];
      latLngs.push(ll);

      const marker = L.marker(ll, {
        icon: this.buildIcon(st, null, "vwc", false),
        keyboard: true,
        title: st.name,
      });

      marker.on("click", () => {
        this.onSelectStation(st.id);
      });

      marker.bindTooltip("", {
        direction: "top",
        offset: [0, -16],
        opacity: 0.98,
      });

      marker.addTo(this.map);
      this.markers.set(st.id, marker);
    }

    if (latLngs.length) {
      this.bounds = L.latLngBounds(latLngs);
      if (this.bounds.isValid()) {
        this.map.fitBounds(this.bounds, { padding: [90, 90], maxZoom: 14 });
      }
    }
  }

  buildIcon(station, value, metricId, isSelected) {
    const hasVal = value !== null && value !== undefined && !Number.isNaN(value);
    const color = hasVal ? interpolateColor(metricId, value) : "#64748b";
    const meta = MAP_METRICS[metricId];

    if (!hasVal) {
      const cls = isSelected ? "gis-beacon is-inactive is-selected" : "gis-beacon is-inactive";
      return L.divIcon({
        html: `<div class="${cls}"><span class="gis-beacon-anchor"></span></div>`,
        className: "sensor-div-icon",
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });
    }

    const shortUnit = metricId === "vwc" ? "%" : metricId === "ec" ? "" : meta.unit;
    const displayVal = `${formatMetricValue(metricId, value)}${shortUnit}`;
    const cls = isSelected ? "gis-beacon is-selected" : "gis-beacon";
    const [dx, dy] = BEACON_OFFSETS[station.id] || [0, -28];
    const len = Math.hypot(dx, dy);
    const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI - 90;

    const html = `
      <div class="${cls}">
        <span class="gis-beacon-stem" style="height:${len.toFixed(1)}px;transform:rotate(${angleDeg.toFixed(1)}deg)"></span>
        <div class="gis-beacon-pill" style="left:${dx}px;top:${dy}px">
          <span class="gis-beacon-swatch" style="background:${color}"></span>
          <span class="gis-beacon-code">${station.short_label}</span>
          <span class="gis-beacon-val">${displayVal}</span>
        </div>
        <span class="gis-beacon-anchor" style="background:${color}"></span>
      </div>
    `;

    return L.divIcon({
      html,
      className: "sensor-div-icon",
      iconSize: [0, 0],
      iconAnchor: [0, 0],
    });
  }

  updateMarkers({ dailySummary, dateStr, metricId, depthKey, selectedStationId, activeOnly }) {
    const fieldKey = getMetricFieldKey(metricId, depthKey);
    const meta = MAP_METRICS[metricId];
    let activeCount = 0;

    for (const st of this.stations) {
      const marker = this.markers.get(st.id);
      if (!marker) continue;

      const val = getDailyValue(dailySummary, st.id, dateStr, fieldKey, 0);
      const hasVal = val !== null && val !== undefined;
      if (hasVal) activeCount++;

      const shouldShow = !activeOnly || hasVal || st.id === selectedStationId;
      if (shouldShow) {
        if (!this.map.hasLayer(marker)) marker.addTo(this.map);
        marker.setIcon(this.buildIcon(st, val, metricId, st.id === selectedStationId));
        marker.setZIndexOffset(st.id === selectedStationId ? 1000 : hasVal ? 300 : 0);

        const valStr = hasVal
          ? `${formatMetricValue(metricId, val)} ${meta.unit}`
          : "Nincs mérés ezen a napon";
        marker.setTooltipContent(
          `<strong>${st.name}</strong><br>${st.soil_type} (${st.relief})<br><b>${meta.shortLabel}:</b> ${valStr}`
        );
      } else if (this.map.hasLayer(marker)) {
        this.map.removeLayer(marker);
      }
    }

    return activeCount;
  }

  fitAll() {
    if (this.bounds && this.bounds.isValid()) {
      this.map.fitBounds(this.bounds, { padding: [90, 90], maxZoom: 14 });
    }
  }

  focusStation(station, dockOpen = false) {
    if (!station) return;
    if (!dockOpen) {
      this.map.panTo([station.lat, station.lng], { animate: true });
      return;
    }
    const isMobile = window.innerWidth <= 860;
    const pt = this.map.latLngToContainerPoint([station.lat, station.lng]);
    // On mobile peek state the card is compact (~170px), so a gentle 9% downward pan keeps the beacon centered cleanly
    const factor = isMobile ? 0.09 : 0.18;
    const offsetPx = Math.round(this.map.getSize().y * factor);
    const targetLatLng = this.map.containerPointToLatLng([pt.x, pt.y + offsetPx]);
    this.map.panTo(targetLatLng, { animate: true });
  }

  invalidateSize() {
    if (this.map) {
      this.map.invalidateSize();
    }
  }

  destroy() {
    if (this.map) {
      this.map.off();
      this.map.remove();
      this.map = null;
    }
  }
}
