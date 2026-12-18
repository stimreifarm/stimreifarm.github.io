import { APP_CONFIG, MAP_METRICS } from "./config.js?v=5";

const DEPTH_PALETTE = [
  { key: "1", label: "10 cm", color: "#34d399" },
  { key: "2", label: "20 cm", color: "#38bdf8" },
  { key: "3", label: "30 cm", color: "#fbbf24" },
  { key: "4", label: "50 cm", color: "#c084fc" },
];

const COMPARE_COLORS = ["#22d3ee", "#34d399", "#fbbf24", "#fb7185"];

export class ChartManager {
  constructor(stationCanvas, compareCanvas) {
    this.stationCanvas = stationCanvas;
    this.compareCanvas = compareCanvas;
    this.stationChart = null;
    this.compareChart = null;
  }

  resetStationZoom() {
    if (this.stationChart && typeof this.stationChart.resetZoom === "function") {
      this.stationChart.resetZoom();
    }
  }

  resize() {
    if (this.stationChart) {
      this.stationChart.resize();
    }
  }

  renderStationChart({
    station,
    tab,
    resolution,
    dailySummary,
    hourlySeries,
    fromDate,
    toDate,
    showThresholds,
    ecLogScale,
    deviceFilter,
  }) {
    if (this.stationChart) {
      this.stationChart.destroy();
      this.stationChart = null;
    }

    const { labels, datasets, yTitle, isLog } =
      resolution === "hourly" && hourlySeries
        ? this.buildHourlyDatasets({
            tab,
            hourlySeries,
            fromDate,
            toDate,
            ecLogScale,
            deviceFilter,
          })
        : this.buildDailyDatasets({
            stationId: station.id,
            tab,
            dailySummary,
            fromDate,
            toDate,
            ecLogScale,
            deviceFilter,
          });

    const annotations = this.buildAnnotations({
      station,
      tab,
      labels,
      showThresholds,
    });

    const ctx = this.stationCanvas.getContext("2d");
    this.stationChart = new Chart(ctx, {
      type: "line",
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        elements: {
          point: { radius: 0, hoverRadius: 4 },
          line: { borderWidth: 1.9, tension: 0.15 },
        },
        scales: {
          x: {
            ticks: {
              maxTicksLimit: window.innerWidth <= 860 ? 4 : 10,
              maxRotation: 0,
              font: { family: "JetBrains Mono", size: 10 },
              color: "#7e909e",
            },
            grid: { color: "rgba(255, 255, 255, 0.05)" },
          },
          y: {
            type: isLog ? "logarithmic" : "linear",
            title: {
              display: true,
              text: yTitle,
              font: { family: "Plus Jakarta Sans", size: 11, weight: "600" },
              color: "#a8b7c4",
            },
            ticks: {
              font: { family: "JetBrains Mono", size: 10 },
              color: "#8ea0ae",
            },
            grid: { color: "rgba(255, 255, 255, 0.07)" },
          },
        },
        plugins: {
          legend: {
            position: "bottom",
            labels: {
              boxWidth: 12,
              boxHeight: 2,
              color: "#c7d3dc",
              font: { family: "Plus Jakarta Sans", size: 11 },
              filter: (item) => !item.text.startsWith("_band_"),
            },
          },
          tooltip: {
            backgroundColor: "rgba(12, 18, 24, 0.96)",
            borderColor: "rgba(255, 255, 255, 0.16)",
            borderWidth: 1,
            titleColor: "#edf3f7",
            bodyColor: "#cbd5e1",
            titleFont: { family: "JetBrains Mono", size: 11 },
            bodyFont: { family: "JetBrains Mono", size: 11 },
            filter: (item) => !item.dataset.label.startsWith("_band_"),
          },
          annotation: { annotations },
          zoom: {
            pan: { enabled: true, mode: "x" },
            zoom: {
              wheel: { enabled: true },
              pinch: { enabled: true },
              mode: "x",
            },
          },
        },
      },
    });
  }

  buildDailyDatasets({ stationId, tab, dailySummary, fromDate, toDate, ecLogScale, deviceFilter }) {
    const stData = dailySummary.stations[stationId];
    const indices = [];
    const labels = [];

    stData.idx.forEach((dateIdx, pos) => {
      const d = dailySummary.dates[dateIdx];
      if (fromDate && d < fromDate) return;
      if (toDate && d > toDate) return;
      if (deviceFilter && deviceFilter !== "ALL" && stData.dev[pos] !== deviceFilter) return;
      indices.push(pos);
      labels.push(d);
    });

    const datasets = [];
    let yTitle = "";
    let isLog = false;

    if (tab === "vwc" || tab === "temp" || tab === "ec") {
      const prefix = tab === "vwc" ? "vwc" : tab === "temp" ? "t" : "ec";
      yTitle =
        tab === "vwc"
          ? "Talajnedvesség (V/V%)"
          : tab === "temp"
          ? "Talajhőmérséklet (°C)"
          : "Vezetőképesség (EC)";
      isLog = tab === "ec" && ecLogScale;

      if (tab === "temp") {
        datasets.push({
          label: "Felszín 0 cm",
          data: indices.map((p) => (stData.temp_0cm[p] ? stData.temp_0cm[p][0] : null)),
          borderColor: "#fb7185",
          borderDash: [4, 3],
          borderWidth: 1.5,
          spanGaps: false,
        });
      }

      for (const dp of DEPTH_PALETTE) {
        const key = `${prefix}${dp.key}`;
        datasets.push({
          label: dp.label,
          data: indices.map((p) => {
            const arr = stData[key]?.[p];
            if (!arr) return null;
            return isLog && arr[0] <= 0 ? null : arr[0];
          }),
          borderColor: dp.color,
          backgroundColor: dp.color,
          spanGaps: false,
        });
      }
    } else if (tab === "air") {
      yTitle = "Hőmérséklet (°C) / Páratartalom (%)";
      datasets.push(
        {
          label: "Levegő max (°C)",
          data: indices.map((p) => (stData.air_temp[p] ? stData.air_temp[p][2] : null)),
          borderColor: "rgba(251, 191, 36, 0.32)",
          borderWidth: 1,
          fill: false,
          spanGaps: false,
        },
        {
          label: "Levegő átlag (°C)",
          data: indices.map((p) => (stData.air_temp[p] ? stData.air_temp[p][0] : null)),
          borderColor: "#fbbf24",
          spanGaps: false,
        },
        {
          label: "Levegő min (°C)",
          data: indices.map((p) => (stData.air_temp[p] ? stData.air_temp[p][1] : null)),
          borderColor: "rgba(251, 191, 36, 0.32)",
          borderWidth: 1,
          fill: "-2",
          backgroundColor: "rgba(251, 191, 36, 0.12)",
          spanGaps: false,
        },
        {
          label: "Felszín 0 cm (°C)",
          data: indices.map((p) => (stData.temp_0cm[p] ? stData.temp_0cm[p][0] : null)),
          borderColor: "#34d399",
          spanGaps: false,
        },
        {
          label: "Páratartalom (%)",
          data: indices.map((p) => (stData.air_rh[p] ? stData.air_rh[p][0] : null)),
          borderColor: "#38bdf8",
          borderDash: [4, 3],
          spanGaps: false,
        }
      );
    }

    return { labels, datasets, yTitle, isLog };
  }

  buildHourlyDatasets({ tab, hourlySeries, fromDate, toDate, ecLogScale, deviceFilter }) {
    const indices = [];
    const labels = [];

    for (let i = 0; i < hourlySeries.ts.length; i++) {
      const ts = hourlySeries.ts[i];
      const day = ts.slice(0, 10);
      if (fromDate && day < fromDate) continue;
      if (toDate && day > toDate) continue;
      if (deviceFilter && deviceFilter !== "ALL" && hourlySeries.dev[i] !== deviceFilter) continue;
      indices.push(i);
      labels.push(ts.replace("T", " "));
    }

    const datasets = [];
    let yTitle = "";
    let isLog = false;

    if (tab === "vwc" || tab === "temp" || tab === "ec") {
      const prefix = tab === "vwc" ? "vwc" : tab === "temp" ? "t" : "ec";
      yTitle =
        tab === "vwc"
          ? "Talajnedvesség (V/V%)"
          : tab === "temp"
          ? "Talajhőmérséklet (°C)"
          : "Vezetőképesség (EC)";
      isLog = tab === "ec" && ecLogScale;

      if (tab === "temp") {
        datasets.push({
          label: "Felszín 0 cm",
          data: indices.map((i) => hourlySeries.temp_0cm[i]),
          borderColor: "#fb7185",
          borderDash: [4, 3],
          borderWidth: 1.4,
          spanGaps: false,
        });
      }

      for (const dp of DEPTH_PALETTE) {
        const key = `${prefix}${dp.key}`;
        datasets.push({
          label: dp.label,
          data: indices.map((i) => {
            const v = hourlySeries[key][i];
            return isLog && v !== null && v <= 0 ? null : v;
          }),
          borderColor: dp.color,
          spanGaps: false,
        });
      }
    } else if (tab === "air") {
      yTitle = "Hőmérséklet (°C) / Páratartalom (%)";
      datasets.push(
        {
          label: "Levegő (°C)",
          data: indices.map((i) => hourlySeries.air_temp[i]),
          borderColor: "#fbbf24",
          spanGaps: false,
        },
        {
          label: "Felszín 0 cm (°C)",
          data: indices.map((i) => hourlySeries.temp_0cm[i]),
          borderColor: "#34d399",
          spanGaps: false,
        },
        {
          label: "Páratartalom (%)",
          data: indices.map((i) => hourlySeries.air_rh[i]),
          borderColor: "#38bdf8",
          borderDash: [4, 3],
          spanGaps: false,
        }
      );
    }

    return { labels, datasets, yTitle, isLog };
  }

  buildAnnotations({ station, tab, labels, showThresholds }) {
    const annotations = {};

    if (station.replacement && labels.length) {
      const repDate = station.replacement.date;
      const matchIdx = labels.findIndex((lbl) => lbl.slice(0, 10) >= repDate);
      if (matchIdx >= 0 && labels[0].slice(0, 10) <= repDate) {
        annotations.replacementLine = {
          type: "line",
          xMin: matchIdx,
          xMax: matchIdx,
          borderColor: "#fbbf24",
          borderWidth: 1.5,
          borderDash: [5, 4],
          label: {
            display: true,
            content: `${station.replacement.from} → ${station.replacement.to}`,
            position: "end",
            yAdjust: 6,
            backgroundColor: "rgba(120, 53, 15, 0.92)",
            color: "#fef3c7",
            font: { family: "JetBrains Mono", size: 10, weight: "600" },
          },
        };
      }
    }

    if (showThresholds && (tab === "temp" || tab === "air")) {
      APP_CONFIG.AGRONOMIC_THRESHOLDS_C.forEach((th, idx) => {
        annotations[`thresh_${idx}`] = {
          type: "line",
          yMin: th.value,
          yMax: th.value,
          borderColor: th.color,
          borderWidth: 1.1,
          borderDash: th.dash,
          label: {
            display: true,
            content: th.label,
            position: "end",
            backgroundColor: "rgba(12, 18, 24, 0.88)",
            color: th.color,
            font: { family: "Plus Jakarta Sans", size: 9, weight: "600" },
            padding: 3,
          },
        };
      });
    }

    return annotations;
  }

  renderCompareChart({ stations, dailySummary, metricId, depthKey, fromDate, toDate, ecLog }) {
    if (this.compareChart) {
      this.compareChart.destroy();
      this.compareChart = null;
    }

    const meta = MAP_METRICS[metricId];
    const fieldKey = meta.hasDepth ? `${metricId}${depthKey}` : metricId;
    const isLog = metricId === "ec" && ecLog;

    const labels = dailySummary.dates.filter((d) => {
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
      return true;
    });

    const datasets = [];
    const statsRows = [];

    stations.forEach((st, idx) => {
      const lookup = dailySummary._lookup[st.id];
      const stData = dailySummary.stations[st.id];
      const vals = [];
      let frostDays = 0;
      let firstSpring10C = null;

      for (const d of labels) {
        const pos = lookup.get(d);
        const arr = pos !== undefined ? stData[fieldKey]?.[pos] : null;
        const v = arr ? arr[0] : null;
        vals.push(isLog && v !== null && v <= 0 ? null : v);

        if (v !== null) {
          if (v < 0) frostDays++;
          if (
            !firstSpring10C &&
            d >= "2026-02-01" &&
            d <= "2026-06-30" &&
            (metricId === "t" || metricId === "temp_0cm" || metricId === "air_temp") &&
            v >= 10.0
          ) {
            firstSpring10C = d;
          }
        }
      }

      const validVals = vals.filter((x) => x !== null);
      const avg = validVals.length
        ? validVals.reduce((a, b) => a + b, 0) / validVals.length
        : null;
      const min = validVals.length ? Math.min(...validVals) : null;
      const max = validVals.length ? Math.max(...validVals) : null;

      datasets.push({
        label: st.name,
        data: vals,
        borderColor: COMPARE_COLORS[idx % COMPARE_COLORS.length],
        spanGaps: false,
      });

      statsRows.push({
        station: st,
        avg,
        min,
        max,
        frostDays,
        firstSpring10C,
        hasTemp: metricId === "t" || metricId === "temp_0cm" || metricId === "air_temp",
      });
    });

    const ctx = this.compareCanvas.getContext("2d");
    this.compareChart = new Chart(ctx, {
      type: "line",
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        elements: {
          point: { radius: 0, hoverRadius: 4 },
          line: { borderWidth: 2, tension: 0.15 },
        },
        scales: {
          x: {
            ticks: {
              maxTicksLimit: 9,
              maxRotation: 0,
              color: "#8ea0ae",
              font: { family: "JetBrains Mono", size: 10 },
            },
            grid: { color: "rgba(255, 255, 255, 0.05)" },
          },
          y: {
            type: isLog ? "logarithmic" : "linear",
            title: { display: true, text: `${meta.label} (${meta.unit})`, color: "#a8b7c4" },
            ticks: { color: "#8ea0ae", font: { family: "JetBrains Mono", size: 10 } },
            grid: { color: "rgba(255, 255, 255, 0.07)" },
          },
        },
        plugins: {
          legend: {
            position: "bottom",
            labels: { color: "#cbd5e1", font: { family: "Plus Jakarta Sans", size: 11 } },
          },
          tooltip: {
            backgroundColor: "rgba(12, 18, 24, 0.96)",
            borderColor: "rgba(255, 255, 255, 0.16)",
            borderWidth: 1,
          },
        },
      },
    });

    return statsRows;
  }
}
