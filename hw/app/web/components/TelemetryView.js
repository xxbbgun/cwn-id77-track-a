"use client";
import { useEffect, useState } from "react";

function ago(t) {
  if (!t) return "—";
  const s = Math.max(0, Math.round((Date.now() - new Date(t).getTime()) / 1000));
  return `${s} วินาทีที่แล้ว`;
}

export default function TelemetryView() {
  const [d, setD] = useState(null);

  useEffect(() => {
    const load = () => fetch("/api/telemetry", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((x) => x && setD(x)).catch(() => {});
    load();
    const t = setInterval(load, 1000);
    return () => clearInterval(t);
  }, []);

  return (
    <>
      <div className="stats">
        <div className="stat">
          <div className="v" data-testid="telemetry-pending">{d ? d.pending : ""}</div>
          <div className="k">งานปกติที่รอ + กำลังประมวลผล (เพดาน 200)</div>
        </div>
        <div className="stat"><div className="v">{d ? d.urgent_pending : ""}</div><div className="k">งานด่วนที่ค้าง</div></div>
        <div className="stat"><div className="v">{d ? (d.dispatcher?.paused ? "หยุด" : "ทำงาน") : ""}</div><div className="k">Dispatcher</div></div>
        <div className="stat"><div className="v">{d ? d.dispatcher?.urgent_streak : ""}</div><div className="k">ด่วนติดกัน (≤ 4 เมื่อมีงานปกติรอ)</div></div>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>upstream</th><th>สถานะ</th><th className="num">คำตอบสำเร็จ</th><th>ผลล่าสุด</th><th>สำเร็จล่าสุด</th></tr>
          </thead>
          <tbody>
            {(d?.upstreams || []).map((u) => (
              <tr key={u.upstream} data-testid="upstream-row" data-upstream={u.upstream} data-state={u.state} data-count={u.ok_count}>
                <td>{u.upstream}</td>
                <td><span className={`badge ${u.state === "up" ? "OK" : "ALERT"}`}>{u.state}</span></td>
                <td className="num">{u.ok_count}</td>
                <td>{u.last_result}</td>
                <td className="muted">{ago(u.last_ok_at)}</td>
              </tr>
            ))}
            {d && !d.upstreams.length && <tr><td colSpan={5} className="muted">ยังไม่มีคำขอผ่าน NGINX ตั้งแต่ reset</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="muted">NGINX: {d?.ai_base_url}</p>
    </>
  );
}
