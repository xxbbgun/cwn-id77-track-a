// Daily report per unit (G9 · G10 · G11). Uses the status after overrides; day = submit date in Asia/Bangkok.
import { q } from "./db.js";
import { bangkokDate, formatOkRate, isRed, okRateTenths } from "./rules.mjs";

export const UNITS = ["U1", "U2"];

// A real calendar day "YYYY-MM-DD" (2026-02-30 is not): anything else falls back to today, so a bad
// ?date= never reaches PostgreSQL (it answered HTTP 500 before · EXPLORATION.md CH-4).
export function validDay(date) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || ""));
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

export async function dailyReport(date) {
  const day = validDay(date) ? date : bangkokDate();
  const rows = (await q(
    `SELECT unit,
            count(*) FILTER (WHERE status = 'OK')      AS ok,
            count(*) FILTER (WHERE status = 'WARN')    AS warn,
            count(*) FILTER (WHERE status = 'ALERT')   AS alert,
            count(*) FILTER (WHERE status = 'INVALID') AS invalid,
            count(*) FILTER (WHERE status = 'ERROR')   AS error
       FROM items
      WHERE (received_at AT TIME ZONE 'Asia/Bangkok')::date = $1::date
        AND status IN ('OK','WARN','ALERT','INVALID','ERROR')
      GROUP BY unit`,
    [day],
  )).rows;
  const byUnit = Object.fromEntries(rows.map((r) => [r.unit, r]));
  return {
    date: day,
    rows: UNITS.map((unit) => {
      const r = byUnit[unit] || {};
      const n = (k) => Number(r[k] || 0);
      const ok = n("ok"), warn = n("warn"), alert = n("alert"), invalid = n("invalid"), error = n("error");
      const tenths = okRateTenths(ok, warn, alert);
      return {
        date: day, unit, total: ok + warn + alert + invalid + error,
        ok, warn, alert, invalid, error,
        ok_rate: formatOkRate(tenths),
        alert_flag: isRed(tenths) ? "red" : "none",
      };
    }),
  };
}

export function reportCsv(report) {
  const head = "date,unit,total,ok,warn,alert,invalid,error,ok_rate";
  const lines = report.rows.map((r) => [r.date, r.unit, r.total, r.ok, r.warn, r.alert, r.invalid, r.error, r.ok_rate].join(","));
  return [head, ...lines].join("\n") + "\n";
}
