"use client";
import { useCallback, useEffect, useState } from "react";

export default function ReportView({ today }) {
  const [date, setDate] = useState(today);
  const [rows, setRows] = useState([]);

  const load = useCallback(async () => {
    const res = await fetch(`/api/report?date=${encodeURIComponent(date)}`, { cache: "no-store" });
    if (res.ok) setRows((await res.json()).rows);
  }, [date]);

  useEffect(() => {
    load();
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, [load]);

  return (
    <>
      <div className="card row">
        <label htmlFor="d" style={{ margin: 0 }}>วันที่</label>
        <input id="d" type="date" data-testid="report-date" value={date} onChange={(e) => setDate(e.target.value)} style={{ width: 180 }} />
        <a className="btn secondary" data-testid="report-export-csv" href={`/api/report/csv?date=${encodeURIComponent(date)}`} download>
          ส่งออก CSV
        </a>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>เขต</th><th className="num">ทั้งหมด</th><th className="num">OK</th><th className="num">WARN</th>
              <th className="num">ALERT</th><th className="num">INVALID</th><th className="num">ERROR</th><th className="num">อัตราปกติ</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.unit}
                className={r.alert_flag === "red" ? "red" : ""}
                data-testid="report-row"
                data-unit={r.unit}
                data-ok-rate={r.ok_rate}
                data-alert={r.alert_flag}
                data-total={r.total}
                data-n-ok={r.ok}
                data-n-warn={r.warn}
                data-n-alert={r.alert}
                data-n-invalid={r.invalid}
                data-n-error={r.error}
              >
                <td>{r.unit}</td>
                <td className="num">{r.total}</td>
                <td className="num">{r.ok}</td>
                <td className="num">{r.warn}</td>
                <td className="num">{r.alert}</td>
                <td className="num">{r.invalid}</td>
                <td className="num">{r.error}</td>
                <td className={`num ${r.alert_flag === "red" ? "rate-red" : ""}`}>{r.ok_rate === "NA" ? "NA" : `${r.ok_rate}%`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
