import {
  APP_CONFIG,
  MAP_METRICS,
  PERIOD_PRESETS,
  formatMetricValue,
  getMetricFieldKey,
  interpolateColor,
} from "./config.js?v=6";
import { isCryptoAvailable } from "./crypto.js?v=6";
import {
  getDailyRecord,
  getDailySummary,
  getDailyValue,
  getDecryptedImageUrl,
  getStationSeries,
  getStationsPayload,
  logoutApp,
  tryAutoUnlock,
  unlockApp,
} from "./api.js?v=6";
import { SensorMap } from "./map.js?v=6";
import { ChartManager } from "./charts.js?v=6";
import { exportStationsCsv } from "./export.js?v=6";

const state = {
  stationsPayload: null,
  stations: [],
  stationById: new Map(),
  dailySummary: null,
  dates: [],

  selectedDate: APP_CONFIG.PARCEL_FALLBACK_DATE,
  mapMetric: "vwc",
  mapDepth: "1",
  activeOnly: false,
  selectedStationId: null,
  dockExpanded: false,
  activePhotoIdx: 0,

  chartTab: "vwc",
  chartResolution: "daily",
  chartPreset: "all",
  chartFrom: "",
  chartTo: "",
  showThresholds: true,
  ecLogScale: false,
  deviceFilter: "ALL",

  playTimer: null,
  lightboxPhotos: [],
  lightboxIndex: 0,
  photoReqToken: 0,
  lightboxReqToken: 0,
};

let sensorMap = null;
let chartManager = null;
const el = {};

function cacheElements() {
  const ids = [
    "gisViewport",
    "authGate",
    "authChecking",
    "authCard",
    "authForm",
    "authPasswordInput",
    "authTogglePassBtn",
    "authRememberCheck",
    "authError",
    "authSubmitBtn",
    "datasetSpan",
    "mobileTopBar",
    "mobileMetricBtn",
    "mobileMetricLabel",
    "mobileStationsBtn",
    "mobileMoreBtn",
    "mobileMetricPopover",
    "mobileMetricButtons",
    "mobileDepthWrap",
    "mobileDepthButtons",
    "mobileMorePopover",
    "mobileCompareAction",
    "mobileExportAction",
    "mobileFitAction",
    "mobileLogoutAction",
    "mobileAuthorAction",
    "stationMenuBtn",
    "stationMenuPopover",
    "popoverDateLabel",
    "stationQuickList",
    "metricButtons",
    "depthControlGroup",
    "depthButtons",
    "openCompareBtn",
    "openExportBtn",
    "fitBoundsBtn",
    "logoutBtn",
    "floatingTimeline",
    "playTimelineBtn",
    "playIcon",
    "pauseIcon",
    "prevWeekBtn",
    "prevDayBtn",
    "datePickerInput",
    "nextDayBtn",
    "nextWeekBtn",
    "dateRangeSlider",
    "sliderMinLabel",
    "sliderMaxLabel",
    "sliderMetricSummary",
    "activeOnlyToggle",
    "activeCountBadge",
    "legendTitle",
    "legendBar",
    "legendLabels",
    "bottomDock",
    "dockPeekBar",
    "peekSummaryReadings",
    "mobileExpandDockBtn",
    "mobileSheetTabs",
    "stName",
    "stDeviceBadge",
    "replacementNotice",
    "replacementNoticeText",
    "stMetaLine",
    "dockPrevDayBtn",
    "profileDateLabel",
    "dockNextDayBtn",
    "exportStationBtn",
    "toggleDockExpandBtn",
    "expandIcon",
    "collapseIcon",
    "closeDockBtn",
    "profilePhotoCol",
    "profilePhotoTrigger",
    "activeProfileImg",
    "profilePhotoDots",
    "soilProfileGrid",
    "stationMetaLine",
    "chartTabs",
    "periodPresetRow",
    "chartFromDate",
    "chartToDate",
    "thresholdToggleWrap",
    "showThresholdsCheck",
    "ecLogToggleWrap",
    "ecLogScaleCheck",
    "deviceFilterSelect",
    "resetZoomBtn",
    "chartLoadingOverlay",
    "stationChartCanvas",
    "compareDialog",
    "compareStationList",
    "compareMetricSelect",
    "compareDepthWrap",
    "compareDepthSelect",
    "compareFromDate",
    "compareToDate",
    "compareLogWrap",
    "compareLogCheck",
    "compareChartCanvas",
    "compareStatsTable",
    "exportDialog",
    "exportStationGrid",
    "exportSelectAllBtn",
    "exportSelectNoneBtn",
    "exportFromDate",
    "exportToDate",
    "exportResolutionSelect",
    "exportFormatSelect",
    "exportStatusText",
    "runExportBtn",
    "authorDialog",
    "authorCardBody",
    "lightboxDialog",
    "lightboxCloseBtn",
    "lightboxPrevBtn",
    "lightboxNextBtn",
    "lightboxImg",
    "lightboxCaption",
  ];
  for (const id of ids) {
    el[id] = document.getElementById(id);
  }
}

function showAuthCard(errorMsg = "") {
  el.authChecking?.classList.add("hidden");
  el.authCard?.classList.remove("hidden");
  if (errorMsg && el.authError) {
    el.authError.textContent = errorMsg;
    el.authError.classList.remove("hidden");
  } else {
    el.authError?.classList.add("hidden");
  }
}

async function initAuthGate() {
  cacheElements();

  el.authTogglePassBtn?.addEventListener("click", () => {
    if (!el.authPasswordInput) return;
    const isPassword = el.authPasswordInput.type === "password";
    el.authPasswordInput.type = isPassword ? "text" : "password";
    el.authTogglePassBtn.setAttribute(
      "aria-label",
      isPassword ? "Kód elrejtése" : "Kód megjelenítése"
    );
  });

  el.authForm?.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const pwd = el.authPasswordInput?.value?.trim() || "";
    if (!pwd) {
      showAuthCard("Add meg a hozzáférési kódot.");
      el.authPasswordInput?.focus();
      return;
    }

    el.authError?.classList.add("hidden");
    if (el.authSubmitBtn) {
      el.authSubmitBtn.disabled = true;
      el.authSubmitBtn.textContent = "Ellenőrzés…";
    }

    try {
      await unlockApp(pwd, Boolean(el.authRememberCheck?.checked));
      await startApp();
    } catch (err) {
      console.error(err);
      showAuthCard("Hibás hozzáférési kód. Kérlek próbáld újra.");
      el.authPasswordInput?.focus();
      el.authPasswordInput?.select();
    } finally {
      if (el.authSubmitBtn) {
        el.authSubmitBtn.disabled = false;
        el.authSubmitBtn.textContent = "Belépés";
      }
    }
  });

  if (APP_CONFIG.DATA_MODE === "static" && !isCryptoAvailable()) {
    showAuthCard("A biztonságos belépéshez HTTPS kapcsolat szükséges.");
    if (el.authSubmitBtn) el.authSubmitBtn.disabled = true;
    return;
  }

  try {
    const unlocked = await tryAutoUnlock();
    if (unlocked) {
      await startApp();
      return;
    }
    showAuthCard();
    el.authPasswordInput?.focus();
  } catch (err) {
    console.error(err);
    showAuthCard(`Nem sikerült elérni az adatokat: ${err.message}`);
  }
}

async function startApp() {
  el.authGate?.classList.add("hidden");
  el.gisViewport?.classList.remove("hidden");

  try {
    const [stationsPayload, dailySummary] = await Promise.all([
      getStationsPayload(),
      getDailySummary(),
    ]);

    state.stationsPayload = stationsPayload;
    state.stations = stationsPayload.stations;
    state.stations.forEach((s) => state.stationById.set(s.id, s));
    state.dailySummary = dailySummary;
    state.dates = dailySummary.dates;

    const minD = stationsPayload.date_min;
    const maxD = stationsPayload.date_max;
    state.chartFrom = minD;
    state.chartTo = maxD;
    if (!state.dates.includes(state.selectedDate)) {
      state.selectedDate = minD;
    }

    el.datasetSpan.textContent = `ROOTS · ${state.stations.length} pont · ${minD.slice(0, 7)}–${maxD.slice(0, 7)}`;

    initTimelineControls(minD, maxD);
    initPeriodPresets();
    initModals();
    populateAuthorDialog();

    sensorMap = new SensorMap(
      "map",
      state.stations,
      (stId) => selectStation(stId),
      () => openAuthorDialog()
    );
    chartManager = new ChartManager(el.stationChartCanvas, el.compareChartCanvas);

    bindEvents();
    updateLegend();
    refreshMapAndProfile();

    const hashId = window.location.hash.replace("#", "").trim();
    if (hashId && state.stationById.has(hashId)) {
      selectStation(hashId);
    }
  } catch (err) {
    console.error(err);
    alert(`Nem sikerült betölteni a szenzoradatokat: ${err.message}`);
  }
}

function initTimelineControls(minD, maxD) {
  el.datePickerInput.min = minD;
  el.datePickerInput.max = maxD;
  el.datePickerInput.value = state.selectedDate;

  el.dateRangeSlider.min = 0;
  el.dateRangeSlider.max = state.dates.length - 1;
  el.dateRangeSlider.value = Math.max(0, state.dates.indexOf(state.selectedDate));

  el.sliderMinLabel.textContent = minD;
  el.sliderMaxLabel.textContent = maxD;

  el.chartFromDate.min = minD;
  el.chartFromDate.max = maxD;
  el.chartToDate.min = minD;
  el.chartToDate.max = maxD;
  el.chartFromDate.value = minD;
  el.chartToDate.value = maxD;
}

function renderStationPopover() {
  el.popoverDateLabel.textContent = state.selectedDate;
  const fieldKey = getMetricFieldKey(state.mapMetric, state.mapDepth);
  const meta = MAP_METRICS[state.mapMetric];
  el.stationQuickList.innerHTML = "";

  for (const st of state.stations) {
    const val = getDailyValue(state.dailySummary, st.id, state.selectedDate, fieldKey, 0);
    const hasVal = val !== null && val !== undefined;
    const dotColor = hasVal ? interpolateColor(state.mapMetric, val) : "#64748b";
    const valText = hasVal ? `${formatMetricValue(state.mapMetric, val)} ${meta.unit}` : "–";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `popover-item${st.id === state.selectedStationId ? " is-selected" : ""}`;
    btn.innerHTML = `
      <span class="popover-item-left">
        <span class="popover-dot" style="background:${dotColor}"></span>
        <span>
          <span class="popover-name">${st.name}</span>
          <span class="popover-soil">${st.soil_type} · ${st.relief}</span>
        </span>
      </span>
      <span class="popover-val mono">${valText}</span>
    `;
    btn.addEventListener("click", () => {
      toggleStationPopover(false);
      selectStation(st.id);
    });
    el.stationQuickList.appendChild(btn);
  }
}

function isMobileViewport() {
  return window.matchMedia("(max-width: 860px)").matches;
}

function closeAllPopovers() {
  el.stationMenuPopover?.classList.add("hidden");
  el.stationMenuBtn?.setAttribute("aria-expanded", "false");
  el.mobileStationsBtn?.setAttribute("aria-expanded", "false");

  el.mobileMetricPopover?.classList.add("hidden");
  el.mobileMetricBtn?.setAttribute("aria-expanded", "false");

  el.mobileMorePopover?.classList.add("hidden");
  el.mobileMoreBtn?.setAttribute("aria-expanded", "false");
}

function toggleStationPopover(forceState) {
  const shouldOpen =
    typeof forceState === "boolean"
      ? forceState
      : el.stationMenuPopover.classList.contains("hidden");
  closeAllPopovers();
  el.stationMenuPopover.classList.toggle("hidden", !shouldOpen);
  el.stationMenuBtn?.setAttribute("aria-expanded", String(shouldOpen));
  el.mobileStationsBtn?.setAttribute("aria-expanded", String(shouldOpen));
  if (shouldOpen) renderStationPopover();
}

function toggleMobilePopover(popoverEl, triggerEl) {
  const shouldOpen = popoverEl.classList.contains("hidden");
  closeAllPopovers();
  popoverEl.classList.toggle("hidden", !shouldOpen);
  triggerEl.setAttribute("aria-expanded", String(shouldOpen));
}

function syncMetricSelection(metricId) {
  state.mapMetric = metricId;
  [el.metricButtons, el.mobileMetricButtons].forEach((grp) => {
    grp?.querySelectorAll(".pill-seg").forEach((b) => {
      b.classList.toggle("active", b.dataset.metric === state.mapMetric);
    });
  });
  const hasDepth = MAP_METRICS[state.mapMetric].hasDepth;
  el.depthControlGroup.classList.toggle("hidden", !hasDepth);
  el.mobileDepthWrap?.classList.toggle("hidden", !hasDepth);
  updateLegend();
  refreshMapAndProfile();
}

function syncDepthSelection(depthKey) {
  state.mapDepth = depthKey;
  [el.depthButtons, el.mobileDepthButtons].forEach((grp) => {
    grp?.querySelectorAll(".pill-seg").forEach((b) => {
      b.classList.toggle("active", b.dataset.depth === state.mapDepth);
    });
  });
  updateLegend();
  refreshMapAndProfile();
}

function setDockExpanded(expanded) {
  state.dockExpanded = expanded;
  el.bottomDock.classList.toggle("is-expanded", expanded);
  el.expandIcon.classList.toggle("hidden", expanded);
  el.collapseIcon.classList.toggle("hidden", !expanded);
  if (expanded) {
    if (isMobileViewport() && el.bottomDock.dataset.mobileView === "chart") {
      setTimeout(() => {
        renderActiveStationChart();
        chartManager?.resize();
      }, 60);
    } else {
      setTimeout(() => chartManager?.resize(), 230);
    }
  }
}

function setMobileSheetView(view) {
  el.bottomDock.dataset.mobileView = view;
  el.mobileSheetTabs?.querySelectorAll(".pill-seg").forEach((b) => {
    b.classList.toggle("active", b.dataset.mobileView === view);
  });
  if (view === "chart") {
    setTimeout(() => {
      renderActiveStationChart();
      chartManager?.resize();
    }, 40);
  }
}

function initPeriodPresets() {
  el.periodPresetRow.innerHTML = "";
  PERIOD_PRESETS.forEach((p) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `preset-btn${p.id === state.chartPreset ? " active" : ""}`;
    btn.dataset.preset = p.id;
    btn.textContent = p.label;
    btn.addEventListener("click", () => {
      state.chartPreset = p.id;
      state.chartFrom = p.from;
      state.chartTo = p.to;
      el.chartFromDate.value = p.from;
      el.chartToDate.value = p.to;
      el.periodPresetRow.querySelectorAll(".preset-btn").forEach((b) => {
        b.classList.toggle("active", b.dataset.preset === p.id);
      });
      renderActiveStationChart();
    });
    el.periodPresetRow.appendChild(btn);
  });
}

function initModals() {
  document.querySelectorAll("[data-close-dialog]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.getElementById(btn.dataset.closeDialog)?.close();
    });
  });

  const defaultCompare = new Set(["ST_B048", "ST_B021", "ST_B002"]);
  el.compareStationList.innerHTML = "";
  for (const st of state.stations) {
    const checked = defaultCompare.has(st.id);
    const lbl = document.createElement("label");
    lbl.className = `chip-toggle${checked ? " is-checked" : ""}`;
    lbl.innerHTML = `<input type="checkbox" value="${st.id}" ${checked ? "checked" : ""}><span>${st.short_label} (${st.soil_type.split(" ")[0]})</span>`;
    const cb = lbl.querySelector("input");
    cb.addEventListener("change", () => {
      const activeBoxes = el.compareStationList.querySelectorAll("input:checked");
      if (activeBoxes.length > 4) {
        cb.checked = false;
        return;
      }
      lbl.classList.toggle("is-checked", cb.checked);
      renderComparison();
    });
    el.compareStationList.appendChild(lbl);
  }

  el.compareFromDate.min = state.stationsPayload.date_min;
  el.compareFromDate.max = state.stationsPayload.date_max;
  el.compareToDate.min = state.stationsPayload.date_min;
  el.compareToDate.max = state.stationsPayload.date_max;
  el.compareFromDate.value = state.stationsPayload.date_min;
  el.compareToDate.value = state.stationsPayload.date_max;

  el.exportStationGrid.innerHTML = "";
  for (const st of state.stations) {
    const lbl = document.createElement("label");
    lbl.className = "export-station-item";
    lbl.innerHTML = `<input type="checkbox" value="${st.id}" checked><span>${st.name}</span>`;
    el.exportStationGrid.appendChild(lbl);
  }
  el.exportFromDate.min = state.stationsPayload.date_min;
  el.exportFromDate.max = state.stationsPayload.date_max;
  el.exportToDate.min = state.stationsPayload.date_min;
  el.exportToDate.max = state.stationsPayload.date_max;
  el.exportFromDate.value = state.stationsPayload.date_min;
  el.exportToDate.value = state.stationsPayload.date_max;
}

function openAuthorDialog() {
  el.authorDialog?.showModal();
}

function populateAuthorDialog() {
  if (!el.authorCardBody) return;
  const email = ["tdeak93", "gmail.com"].join("@");

  el.authorCardBody.innerHTML = `
    <div class="author-profile">
      <div class="author-avatar" aria-hidden="true">DT</div>
      <div>
        <h3 class="author-name">Deák Tamás</h3>
        <p class="author-role">Geográfus, geoinformatikus &amp; adatelemző · Szenzor- és téradat-alapú döntéstámogatás</p>
      </div>
    </div>

    <div class="author-links">
      <a class="author-link-card" href="https://talajguru.hu" target="_blank" rel="noopener noreferrer">
        <span class="author-link-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/>
            <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
          </svg>
        </span>
        <span class="author-link-meta">
          <span class="author-link-title-row">
            <span class="author-link-title">talajguru.hu</span>
            <span class="author-badge">Saját projekt</span>
          </span>
          <span class="author-link-sub">Okos talajtérképezés, zónázás és precíziós öntözés-támogatás</span>
        </span>
      </a>

      <a class="author-link-card" href="https://www.linkedin.com/in/de%C3%A1k-tam%C3%A1s-65982a170/" target="_blank" rel="noopener noreferrer">
        <span class="author-link-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z"/>
            <rect x="2" y="9" width="4" height="12"/><circle cx="4" cy="4" r="2"/>
          </svg>
        </span>
        <span class="author-link-meta">
          <span class="author-link-title-row">
            <span class="author-link-title">LinkedIn</span>
          </span>
          <span class="author-link-sub">Szakmai profil és kapcsolat</span>
        </span>
      </a>

      <div class="author-link-card author-email-row">
        <a class="author-email-link" href="mailto:${email}">
          <span class="author-link-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/>
              <polyline points="22,6 12,13 2,6"/>
            </svg>
          </span>
          <span class="author-link-meta">
            <span class="author-link-title-row">
              <span class="author-link-title mono">${email}</span>
            </span>
            <span class="author-link-sub">Közvetlen e-mail küldés</span>
          </span>
        </a>
        <button type="button" class="author-copy-btn" id="copyAuthorEmailBtn">Másolás</button>
      </div>
    </div>
  `;

  const copyBtn = document.getElementById("copyAuthorEmailBtn");
  copyBtn?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(email);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = email;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    copyBtn.textContent = "Másolva ✓";
    setTimeout(() => {
      copyBtn.textContent = "Másolás";
    }, 1800);
  });
}

function bindEvents() {
  el.stationMenuBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleStationPopover();
  });

  el.mobileStationsBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleStationPopover();
  });

  el.mobileMetricBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleMobilePopover(el.mobileMetricPopover, el.mobileMetricBtn);
  });

  el.mobileMoreBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleMobilePopover(el.mobileMorePopover, el.mobileMoreBtn);
  });

  document.addEventListener("click", (e) => {
    const insidePopover =
      el.stationMenuPopover?.contains(e.target) ||
      el.mobileMetricPopover?.contains(e.target) ||
      el.mobileMorePopover?.contains(e.target);
    const onTrigger =
      el.stationMenuBtn?.contains(e.target) ||
      el.mobileStationsBtn?.contains(e.target) ||
      el.mobileMetricBtn?.contains(e.target) ||
      el.mobileMoreBtn?.contains(e.target);
    if (!insidePopover && !onTrigger) {
      closeAllPopovers();
    }
  });

  // Metric & depth pill buttons (desktop + mobile)
  [el.metricButtons, el.mobileMetricButtons].forEach((grp) => {
    grp?.querySelectorAll(".pill-seg").forEach((btn) => {
      btn.addEventListener("click", () => {
        syncMetricSelection(btn.dataset.metric);
        if (grp === el.mobileMetricButtons && !MAP_METRICS[btn.dataset.metric].hasDepth) {
          closeAllPopovers();
        }
      });
    });
  });

  [el.depthButtons, el.mobileDepthButtons].forEach((grp) => {
    grp?.querySelectorAll(".pill-seg").forEach((btn) => {
      btn.addEventListener("click", () => {
        syncDepthSelection(btn.dataset.depth);
        if (grp === el.mobileDepthButtons) closeAllPopovers();
      });
    });
  });

  el.mobileCompareAction?.addEventListener("click", () => {
    closeAllPopovers();
    el.compareDialog.showModal();
    renderComparison();
  });
  el.mobileExportAction?.addEventListener("click", () => {
    closeAllPopovers();
    el.exportStatusText.textContent = "Készen áll az exportálásra.";
    el.exportDialog.showModal();
  });
  el.mobileFitAction?.addEventListener("click", () => {
    closeAllPopovers();
    sensorMap.fitAll();
  });
  el.mobileLogoutAction?.addEventListener("click", () => {
    closeAllPopovers();
    logoutApp();
    window.location.reload();
  });
  el.mobileAuthorAction?.addEventListener("click", () => {
    closeAllPopovers();
    openAuthorDialog();
  });
  el.authorDialog?.addEventListener("click", (ev) => {
    if (ev.target === el.authorDialog) el.authorDialog.close();
  });

  el.activeOnlyToggle?.addEventListener("change", () => {
    state.activeOnly = el.activeOnlyToggle.checked;
    refreshMapAndProfile();
  });

  el.fitBoundsBtn?.addEventListener("click", () => sensorMap.fitAll());
  el.logoutBtn?.addEventListener("click", () => {
    logoutApp();
    window.location.reload();
  });

  el.dateRangeSlider?.addEventListener("input", () => {
    setDateByIndex(Number(el.dateRangeSlider.value));
  });

  el.datePickerInput?.addEventListener("change", () => {
    const val = el.datePickerInput.value;
    if (!val) return;
    let idx = state.dates.indexOf(val);
    if (idx < 0) {
      idx = state.dates.findIndex((d) => d >= val);
      if (idx < 0) idx = state.dates.length - 1;
    }
    setDateByIndex(idx);
  });

  el.prevDayBtn?.addEventListener("click", () => stepDate(-1));
  el.nextDayBtn?.addEventListener("click", () => stepDate(1));
  el.prevWeekBtn?.addEventListener("click", () => stepDate(-7));
  el.nextWeekBtn?.addEventListener("click", () => stepDate(7));
  el.dockPrevDayBtn?.addEventListener("click", () => stepDate(-1));
  el.dockNextDayBtn?.addEventListener("click", () => stepDate(1));

  el.playTimelineBtn?.addEventListener("click", togglePlayback);

  el.closeDockBtn?.addEventListener("click", closeDock);
  el.toggleDockExpandBtn?.addEventListener("click", () => {
    setDockExpanded(!state.dockExpanded);
  });

  el.mobileExpandDockBtn?.addEventListener("click", () => {
    setDockExpanded(true);
    setMobileSheetView("chart");
  });

  el.mobileSheetTabs?.querySelectorAll(".pill-seg").forEach((btn) => {
    btn.addEventListener("click", () => {
      setMobileSheetView(btn.dataset.mobileView);
    });
  });

  // Chart tabs & controls
  el.chartTabs?.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.chartTab = btn.dataset.tab;
      el.chartTabs.querySelectorAll(".tab-btn").forEach((b) => {
        b.classList.toggle("active", b.dataset.tab === state.chartTab);
      });
      updateChartControlsVisibility();
      renderActiveStationChart();
    });
  });

  document.querySelectorAll(".chart-res-switch .mini-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.chartResolution = btn.dataset.res;
      document.querySelectorAll(".chart-res-switch .mini-btn").forEach((b) => {
        b.classList.toggle("active", b.dataset.res === state.chartResolution);
      });
      renderActiveStationChart();
    });
  });

  const onCustomDateChange = () => {
    state.chartPreset = "custom";
    state.chartFrom = el.chartFromDate.value;
    state.chartTo = el.chartToDate.value;
    el.periodPresetRow.querySelectorAll(".preset-btn").forEach((b) => b.classList.remove("active"));
    renderActiveStationChart();
  };
  el.chartFromDate?.addEventListener("change", onCustomDateChange);
  el.chartToDate?.addEventListener("change", onCustomDateChange);

  el.showThresholdsCheck?.addEventListener("change", () => {
    state.showThresholds = el.showThresholdsCheck.checked;
    renderActiveStationChart();
  });

  el.ecLogScaleCheck?.addEventListener("change", () => {
    state.ecLogScale = el.ecLogScaleCheck.checked;
    renderActiveStationChart();
  });

  el.deviceFilterSelect?.addEventListener("change", () => {
    state.deviceFilter = el.deviceFilterSelect.value;
    renderActiveStationChart();
  });

  el.resetZoomBtn?.addEventListener("click", () => chartManager.resetStationZoom());

  // Profile photo click -> Lightbox
  el.profilePhotoTrigger?.addEventListener("click", () => {
    const st = state.stationById.get(state.selectedStationId);
    if (st && st.photos?.length) {
      openLightbox(st.photos, state.activePhotoIdx);
    }
  });

  // Modals
  el.openCompareBtn?.addEventListener("click", () => {
    el.compareDialog.showModal();
    renderComparison();
  });
  el.compareMetricSelect?.addEventListener("change", renderComparison);
  el.compareDepthSelect?.addEventListener("change", renderComparison);
  el.compareFromDate?.addEventListener("change", renderComparison);
  el.compareToDate?.addEventListener("change", renderComparison);
  el.compareLogCheck?.addEventListener("change", renderComparison);

  el.openExportBtn?.addEventListener("click", () => {
    el.exportStatusText.textContent = "Készen áll az exportálásra.";
    el.exportDialog.showModal();
  });

  el.exportStationBtn?.addEventListener("click", () => {
    if (!state.selectedStationId) return;
    el.exportStationGrid.querySelectorAll("input").forEach((cb) => {
      cb.checked = cb.value === state.selectedStationId;
    });
    el.exportFromDate.value = state.chartFrom || state.stationsPayload.date_min;
    el.exportToDate.value = state.chartTo || state.stationsPayload.date_max;
    el.exportStatusText.textContent = "Készen áll az exportálásra.";
    el.exportDialog.showModal();
  });

  el.exportSelectAllBtn?.addEventListener("click", () => {
    el.exportStationGrid.querySelectorAll("input").forEach((cb) => (cb.checked = true));
  });
  el.exportSelectNoneBtn?.addEventListener("click", () => {
    el.exportStationGrid.querySelectorAll("input").forEach((cb) => (cb.checked = false));
  });

  el.runExportBtn?.addEventListener("click", handleRunExport);

  // Lightbox navigation
  el.lightboxCloseBtn?.addEventListener("click", () => el.lightboxDialog.close());
  el.lightboxPrevBtn?.addEventListener("click", () => stepLightbox(-1));
  el.lightboxNextBtn?.addEventListener("click", () => stepLightbox(1));
  el.lightboxDialog?.addEventListener("click", (ev) => {
    if (ev.target === el.lightboxDialog) el.lightboxDialog.close();
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && state.selectedStationId && !el.lightboxDialog.open) {
      closeDock();
    }
    if (!el.lightboxDialog.open) return;
    if (ev.key === "ArrowLeft") stepLightbox(-1);
    if (ev.key === "ArrowRight") stepLightbox(1);
  });

  window.addEventListener("resize", () => {
    sensorMap?.invalidateSize();
    chartManager?.resize();
  });
}

function closeDock() {
  state.selectedStationId = null;
  setDockExpanded(false);
  el.bottomDock.classList.remove("is-open");
  el.bottomDock.setAttribute("aria-hidden", "true");
  el.floatingTimeline.classList.remove("is-hidden");
  history.replaceState(null, "", window.location.pathname);
  refreshMapAndProfile();
}

function setDateByIndex(idx) {
  const clamped = Math.max(0, Math.min(state.dates.length - 1, idx));
  state.selectedDate = state.dates[clamped];
  el.dateRangeSlider.value = clamped;
  el.datePickerInput.value = state.selectedDate;
  refreshMapAndProfile();
}

function stepDate(delta) {
  const curIdx = state.dates.indexOf(state.selectedDate);
  setDateByIndex(curIdx + delta);
}

function togglePlayback() {
  if (state.playTimer) {
    clearInterval(state.playTimer);
    state.playTimer = null;
    el.playIcon.classList.remove("hidden");
    el.pauseIcon.classList.add("hidden");
    return;
  }

  el.playIcon.classList.add("hidden");
  el.pauseIcon.classList.remove("hidden");

  state.playTimer = setInterval(() => {
    const curIdx = state.dates.indexOf(state.selectedDate);
    if (curIdx >= state.dates.length - 1) {
      setDateByIndex(0);
    } else {
      setDateByIndex(curIdx + 1);
    }
  }, 320);
}

function updateLegend() {
  const meta = MAP_METRICS[state.mapMetric];
  const depthText = meta.hasDepth ? ` · ${["10", "20", "30", "50"][Number(state.mapDepth) - 1]} cm` : "";
  el.legendTitle.textContent = `${meta.shortLabel}${depthText} (${meta.unit})`;

  const gradientStops = meta.stops
    .map((s, i) => `${s.color} ${(i / (meta.stops.length - 1)) * 100}%`)
    .join(", ");
  el.legendBar.style.background = `linear-gradient(90deg, ${gradientStops})`;
  el.legendLabels.innerHTML = meta.stops.map((s) => `<span>${s.label}</span>`).join("");

  el.sliderMetricSummary.textContent = `${meta.shortLabel}${depthText}`;
  if (el.mobileMetricLabel) {
    el.mobileMetricLabel.textContent = `${meta.shortLabel}${depthText}`;
  }
}

function refreshMapAndProfile() {
  if (!sensorMap) return;
  const activeCount = sensorMap.updateMarkers({
    dailySummary: state.dailySummary,
    dateStr: state.selectedDate,
    metricId: state.mapMetric,
    depthKey: state.mapDepth,
    selectedStationId: state.selectedStationId,
    activeOnly: state.activeOnly,
  });
  el.activeCountBadge.textContent = String(activeCount);

  if (!el.stationMenuPopover.classList.contains("hidden")) {
    renderStationPopover();
  }

  if (state.selectedStationId) {
    renderSoilProfileSnapshot(state.selectedStationId);
  }
}

function selectStation(stationId) {
  const st = state.stationById.get(stationId);
  if (!st) return;

  state.selectedStationId = stationId;
  state.deviceFilter = "ALL";
  state.activePhotoIdx = 0;
  history.replaceState(null, "", `#${stationId}`);

  // Start in compact Peek state on mobile so the map remains usable; keep desktop dock behavior unchanged
  if (isMobileViewport()) {
    setDockExpanded(false);
    setMobileSheetView("chart");
  }

  el.bottomDock.classList.add("is-open");
  el.bottomDock.setAttribute("aria-hidden", "false");
  el.floatingTimeline.classList.add("is-hidden");

  el.stName.textContent = st.name;
  el.stDeviceBadge.textContent = st.devices.join(" → ");
  el.stMetaLine.textContent = `${st.soil_type} · ${st.relief} · ${st.alt_m ?? "–"} m Bf`;

  if (st.replacement) {
    el.replacementNotice.classList.remove("hidden");
    el.replacementNoticeText.textContent = `Csere: ${st.replacement.from} → ${st.replacement.to} (${st.replacement.date})`;
    el.deviceFilterSelect.classList.remove("hidden");
    el.deviceFilterSelect.innerHTML = `<option value="ALL">Összes eszköz</option>${st.devices
      .map((d) => `<option value="${d}">Csak ${d}</option>`)
      .join("")}`;
  } else {
    el.replacementNotice.classList.add("hidden");
    el.deviceFilterSelect.classList.add("hidden");
  }

  el.stationMetaLine.innerHTML = `
    <span>${st.lat.toFixed(5)}, ${st.lng.toFixed(5)}</span>
    <span>${st.start_date} – ${st.end_date} (${st.active_days} nap)</span>
  `;

  renderStationPhotos(st);
  updateChartControlsVisibility();
  refreshMapAndProfile();
  sensorMap.focusStation(st, true);

  if (!isMobileViewport() || state.dockExpanded) {
    setTimeout(() => {
      renderActiveStationChart();
    }, 60);
  }
}

function renderSoilProfileSnapshot(stationId) {
  const rec = getDailyRecord(state.dailySummary, stationId, state.selectedDate);
  el.profileDateLabel.textContent = state.selectedDate;

  if (!rec) {
    if (el.peekSummaryReadings) {
      el.peekSummaryReadings.innerHTML = `<span>${state.selectedDate}</span><span class="muted-text">Ezen a napon nem volt mérés</span>`;
    }
    el.soilProfileGrid.innerHTML = `<div class="profile-row"><span class="muted-text" style="grid-column:1/-1">Ezen a napon (${state.selectedDate}) nem volt mérés.</span></div>`;
    return;
  }

  if (el.peekSummaryReadings) {
    const v10 = rec.vwc1?.[0];
    const t10 = rec.t1?.[0];
    const v50 = rec.vwc4?.[0];
    const t50 = rec.t4?.[0];
    el.peekSummaryReadings.innerHTML = `
      <span><strong>10 cm:</strong> ${v10 != null ? `${formatMetricValue("vwc", v10)}%` : "–"} · ${t10 != null ? `${formatMetricValue("t", t10)} °C` : "–"}</span>
      <span><strong>50 cm:</strong> ${v50 != null ? `${formatMetricValue("vwc", v50)}%` : "–"} · ${t50 != null ? `${formatMetricValue("t", t50)} °C` : "–"}</span>
    `;
  }

  const airT = rec.air_temp?.[0];
  const airRh = rec.air_rh?.[0];
  const t0 = rec.temp_0cm?.[0];

  const rowsHtml = [];

  rowsHtml.push(`
    <div class="profile-row is-air">
      <span class="profile-depth">Levegő</span>
      <div class="profile-metrics">
        <div class="profile-val-line">
          <span>${airT != null ? `${formatMetricValue("air_temp", airT)} °C` : "–"}</span>
          <span>${airRh != null ? `${formatMetricValue("air_rh", airRh)}% RH` : "–"}</span>
        </div>
      </div>
      <span class="profile-ec">${rec.dev}</span>
    </div>
  `);

  rowsHtml.push(`
    <div class="profile-row is-surface">
      <span class="profile-depth">0 cm</span>
      <div class="profile-metrics">
        <div class="profile-val-line">
          <span>${t0 != null ? `${formatMetricValue("temp_0cm", t0)} °C` : "–"}</span>
          <span class="muted-text">Felszín</span>
        </div>
      </div>
      <span class="profile-ec">${rec.n} mérés</span>
    </div>
  `);

  const depths = [
    { key: "1", label: "10 cm" },
    { key: "2", label: "20 cm" },
    { key: "3", label: "30 cm" },
    { key: "4", label: "50 cm" },
  ];

  for (const d of depths) {
    const vwc = rec[`vwc${d.key}`]?.[0];
    const t = rec[`t${d.key}`]?.[0];
    const ec = rec[`ec${d.key}`]?.[0];

    const vwcPct = vwc != null ? Math.min(100, Math.max(0, (vwc / 60) * 100)) : 0;
    const vwcColor = vwc != null ? interpolateColor("vwc", vwc) : "#475569";

    rowsHtml.push(`
      <div class="profile-row">
        <span class="profile-depth">${d.label}</span>
        <div class="profile-metrics">
          <div class="profile-val-line">
            <span style="color:${vwc != null ? vwcColor : "#768896"}">${vwc != null ? `${formatMetricValue("vwc", vwc)}%` : "–"}</span>
            <span>${t != null ? `${formatMetricValue("t", t)} °C` : "–"}</span>
          </div>
          <div class="profile-bar-track"><div class="profile-bar-fill" style="width:${vwcPct}%;background:${vwcColor}"></div></div>
        </div>
        <span class="profile-ec">${ec != null ? `EC ${formatMetricValue("ec", ec)}` : "–"}</span>
      </div>
    `);
  }

  el.soilProfileGrid.innerHTML = rowsHtml.join("");
}

function updateChartControlsVisibility() {
  const isTemp = state.chartTab === "temp" || state.chartTab === "air";
  el.thresholdToggleWrap.classList.toggle("hidden", !isTemp);
  el.ecLogToggleWrap.classList.toggle("hidden", state.chartTab !== "ec");
}

async function renderActiveStationChart() {
  const st = state.stationById.get(state.selectedStationId);
  if (!st || !chartManager) return;

  let hourlySeries = null;
  if (state.chartResolution === "hourly") {
    el.chartLoadingOverlay.classList.remove("hidden");
    try {
      hourlySeries = await getStationSeries(st.id);
    } finally {
      el.chartLoadingOverlay.classList.add("hidden");
    }
  }

  chartManager.renderStationChart({
    station: st,
    tab: state.chartTab,
    resolution: state.chartResolution,
    dailySummary: state.dailySummary,
    hourlySeries,
    fromDate: state.chartFrom,
    toDate: state.chartTo,
    showThresholds: state.showThresholds,
    ecLogScale: state.ecLogScale,
    deviceFilter: state.deviceFilter,
  });
}

async function renderStationPhotos(st) {
  const photos = st.photos || [];
  if (!photos.length) {
    el.profilePhotoCol.classList.add("hidden");
    return;
  }

  el.profilePhotoCol.classList.remove("hidden");
  const idx = Math.min(state.activePhotoIdx, photos.length - 1);
  const reqToken = ++state.photoReqToken;
  el.activeProfileImg.alt = `${st.name} – ${photos[idx].caption}`;
  el.activeProfileImg.removeAttribute("src");

  el.profilePhotoDots.innerHTML = "";
  photos.forEach((ph, i) => {
    const dot = document.createElement("button");
    dot.type = "button";
    dot.className = `photo-dot-btn${i === idx ? " active" : ""}`;
    dot.title = ph.caption;
    dot.setAttribute("aria-label", ph.caption);
    dot.addEventListener("click", () => {
      state.activePhotoIdx = i;
      renderStationPhotos(st);
    });
    el.profilePhotoDots.appendChild(dot);
  });

  try {
    const thumbUrl = await getDecryptedImageUrl(photos[idx].thumb);
    if (state.photoReqToken !== reqToken || state.selectedStationId !== st.id) return;
    el.activeProfileImg.src = thumbUrl;
  } catch (err) {
    console.error("Szelvényfotó betöltési hiba:", err);
  }
}

function openLightbox(photos, index) {
  state.lightboxPhotos = photos;
  state.lightboxIndex = index;
  updateLightboxView();
  el.lightboxDialog.showModal();
}

function stepLightbox(delta) {
  if (!state.lightboxPhotos.length) return;
  const len = state.lightboxPhotos.length;
  state.lightboxIndex = (state.lightboxIndex + delta + len) % len;
  updateLightboxView();
}

async function updateLightboxView() {
  const ph = state.lightboxPhotos[state.lightboxIndex];
  if (!ph) return;
  const reqToken = ++state.lightboxReqToken;
  el.lightboxCaption.textContent = `${state.lightboxIndex + 1} / ${state.lightboxPhotos.length} · ${ph.caption}`;
  el.lightboxImg.removeAttribute("src");
  try {
    const fullUrl = await getDecryptedImageUrl(ph.src);
    if (state.lightboxReqToken !== reqToken) return;
    el.lightboxImg.src = fullUrl;
  } catch (err) {
    console.error("Nagyított fotó betöltési hiba:", err);
  }
}

function renderComparison() {
  const selectedIds = Array.from(el.compareStationList.querySelectorAll("input:checked")).map(
    (cb) => cb.value
  );
  const selectedStations = selectedIds.map((id) => state.stationById.get(id)).filter(Boolean);

  const metricId = el.compareMetricSelect.value;
  const meta = MAP_METRICS[metricId];
  el.compareDepthWrap.classList.toggle("hidden", !meta.hasDepth);
  el.compareLogWrap.classList.toggle("hidden", metricId !== "ec");

  const statsRows = chartManager.renderCompareChart({
    stations: selectedStations,
    dailySummary: state.dailySummary,
    metricId,
    depthKey: el.compareDepthSelect.value,
    fromDate: el.compareFromDate.value,
    toDate: el.compareToDate.value,
    ecLog: el.compareLogCheck.checked,
  });

  const tbody = el.compareStatsTable.querySelector("tbody");
  tbody.innerHTML = statsRows
    .map((r) => {
      const unit = meta.unit;
      const fmt = (v) => (v != null ? `${formatMetricValue(metricId, v)} ${unit}` : "–");
      return `
        <tr>
          <td><strong>${r.station.name}</strong></td>
          <td>${r.station.soil_type}</td>
          <td class="mono">${fmt(r.avg)}</td>
          <td class="mono">${fmt(r.min)}</td>
          <td class="mono">${fmt(r.max)}</td>
          <td class="mono">${r.hasTemp ? `${r.frostDays} nap` : "–"}</td>
          <td class="mono">${r.hasTemp ? r.firstSpring10C ?? "–" : "–"}</td>
        </tr>
      `;
    })
    .join("");
}

async function handleRunExport() {
  const selectedIds = Array.from(el.exportStationGrid.querySelectorAll("input:checked")).map(
    (cb) => cb.value
  );
  if (!selectedIds.length) {
    el.exportStatusText.textContent = "Válassz legalább egy mérőpontot!";
    return;
  }

  const stations = selectedIds.map((id) => state.stationById.get(id)).filter(Boolean);
  el.runExportBtn.disabled = true;
  el.exportStatusText.textContent = "CSV generálása folyamatban…";

  try {
    const res = await exportStationsCsv({
      stations,
      dailySummary: state.dailySummary,
      fromDate: el.exportFromDate.value,
      toDate: el.exportToDate.value,
      resolution: el.exportResolutionSelect.value,
      format: el.exportFormatSelect.value,
    });
    el.exportStatusText.textContent = `Letöltve: ${res.filename} (${res.rowCount.toLocaleString("hu-HU")} sor)`;
  } catch (err) {
    console.error(err);
    el.exportStatusText.textContent = `Hiba az exportálás során: ${err.message}`;
  } finally {
    el.runExportBtn.disabled = false;
  }
}

document.addEventListener("DOMContentLoaded", initAuthGate);
