import { getStationSeries } from "./api.js?v=6";

const DEPTH_CMS = [10, 20, 30, 50];

function formatCsvCell(val, delimiter, commaDecimal) {
  if (val === null || val === undefined) return "";
  let str;
  if (typeof val === "number") {
    str = Number.isInteger(val) ? String(val) : String(val);
    if (commaDecimal) str = str.replace(".", ",");
  } else {
    str = String(val);
  }
  if (str.includes(delimiter) || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function exportStationsCsv({
  stations,
  dailySummary,
  fromDate,
  toDate,
  resolution,
  format,
}) {
  const delimiter = format === "hu_excel" ? ";" : ",";
  const commaDecimal = format === "hu_excel";

  const rows = [];

  if (resolution === "daily") {
    const headers = [
      "Mérőpont",
      "Eszköz",
      "Talajtípus",
      "Dátum",
      "Mérések száma",
      "Levegő hőmérséklet átlag (°C)",
      "Levegő páratartalom átlag (%)",
      "Felszíni hőmérséklet 0 cm (°C)",
    ];
    DEPTH_CMS.forEach((cm) => {
      headers.push(
        `Talajnedvesség ${cm} cm átlag (V/V%)`,
        `Talajhőmérséklet ${cm} cm átlag (°C)`,
        `Vezetőképesség ${cm} cm átlag (EC)`
      );
    });
    rows.push(headers);

    for (const st of stations) {
      const stData = dailySummary.stations[st.id];
      stData.idx.forEach((dateIdx, pos) => {
        const d = dailySummary.dates[dateIdx];
        if (fromDate && d < fromDate) return;
        if (toDate && d > toDate) return;
        const row = [
          st.name,
          stData.dev[pos],
          st.soil_type,
          d,
          stData.n[pos],
          stData.air_temp[pos]?.[0] ?? null,
          stData.air_rh[pos]?.[0] ?? null,
          stData.temp_0cm[pos]?.[0] ?? null,
        ];
        for (let k = 1; k <= 4; k++) {
          row.push(
            stData[`vwc${k}`][pos]?.[0] ?? null,
            stData[`t${k}`][pos]?.[0] ?? null,
            stData[`ec${k}`][pos]?.[0] ?? null
          );
        }
        rows.push(row);
      });
    }
  } else {
    const headers = [
      "Mérőpont",
      "Eszköz",
      "Talajtípus",
      "Időpont",
      "Levegő hőmérséklet (°C)",
      "Levegő páratartalom (%)",
      "Felszíni hőmérséklet 0 cm (°C)",
    ];
    DEPTH_CMS.forEach((cm) => {
      headers.push(
        `Talajnedvesség ${cm} cm (V/V%)`,
        `Talajhőmérséklet ${cm} cm (°C)`,
        `Vezetőképesség ${cm} cm (EC)`
      );
    });
    rows.push(headers);

    for (const st of stations) {
      const ser = await getStationSeries(st.id);
      for (let i = 0; i < ser.ts.length; i++) {
        const ts = ser.ts[i];
        const d = ts.slice(0, 10);
        if (fromDate && d < fromDate) continue;
        if (toDate && d > toDate) continue;
        const row = [
          st.name,
          ser.dev[i],
          st.soil_type,
          ts.replace("T", " "),
          ser.air_temp[i],
          ser.air_rh[i],
          ser.temp_0cm[i],
        ];
        for (let k = 1; k <= 4; k++) {
          row.push(
            ser[`vwc${k}`][i],
            ser[`t${k}`][i],
            ser[`ec${k}`][i]
          );
        }
        rows.push(row);
      }
    }
  }

  const csvBody = rows
    .map((r) => r.map((cell) => formatCsvCell(cell, delimiter, commaDecimal)).join(delimiter))
    .join("\r\n");

  const blob = new Blob(["\uFEFF" + csvBody], { type: "text/csv;charset=utf-8;" });
  const labelPart = stations.length === 1 ? stations[0].id : `${stations.length}_pont`;
  const filename = `tiszaszentimre_${labelPart}_${resolution}_${fromDate}_${toDate}.csv`;

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  return { rowCount: rows.length - 1, filename };
}
