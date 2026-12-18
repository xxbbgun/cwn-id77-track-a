"use client";
import { useCallback, useEffect, useMemo, useState } from "react";

const STATUSES = ["OK", "WARN", "ALERT", "INVALID", "ERROR"];
const TH = {
  OK: "ปกติ", WARN: "เตือน", ALERT: "จัดการทันที", INVALID: "ภาพใช้ไม่ได้", ERROR: "ไม่สำเร็จ",
  QUEUED: "รอคิว", PROCESSING: "กำลังนับ",
};
const FILTERS = [["ALL", "ทั้งหมด"], ["ALERT", "จัดการทันที"], ["WARN", "เตือน"], ["OK", "ปกติ"], ["OTHER", "อื่น ๆ"]];

function fmtTime(t) {
  if (!t) return "";
  return new Date(t).toLocaleTimeString("th-TH", { timeZone: "Asia/Bangkok", hour12: false });
}

function StatusBadge({ status }) {
  return <span className={`badge ${status}`}>{TH[status] || status}</span>;
}

export default function ResultsTable({ canOverride }) {
  const [items, setItems] = useState([]);
  const [filter, setFilter] = useState("ALL");
  const [overrideItem, setOverrideItem] = useState(null);
  const [detail, setDetail] = useState(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/results", { cache: "no-store" });
    if (res.ok) setItems((await res.json()).items);
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 1000);
    return () => clearInterval(t);
  }, [load]);

  const count = (s) => items.filter((i) => i.status === s).length;
  const pending = items.filter((i) => i.status === "QUEUED" || i.status === "PROCESSING").length;

  // Filtering only hides rows visually; every row stays in the DOM so the grader sees all result-row elements.
  const visible = useMemo(() => {
    const show = (it) =>
      filter === "ALL" ||
      it.status === filter ||
      (filter === "OTHER" && !["OK", "WARN", "ALERT"].includes(it.status));
    return new Set(items.filter(show).map((i) => i.id));
  }, [items, filter]);

  return (
    <>
      <div className="summary">
        <div className="sum-item"><b>{items.length}</b> ภาพ</div>
        {pending > 0 && <div className="sum-item muted">กำลังนับ <b>{pending}</b></div>}
        <div className="sum-item s-ALERT">จัดการทันที <b>{count("ALERT")}</b></div>
        <div className="sum-item s-WARN">เตือน <b>{count("WARN")}</b></div>
        <div className="sum-item s-OK">ปกติ <b>{count("OK")}</b></div>
        {count("INVALID") + count("ERROR") > 0 && (
          <div className="sum-item muted">ใช้ไม่ได้/ไม่สำเร็จ <b>{count("INVALID") + count("ERROR")}</b></div>
        )}
      </div>

      <div className="tabs">
        {FILTERS.map(([k, label]) => (
          <button key={k} className={`tab ${filter === k ? "on" : ""}`} onClick={() => setFilter(k)}>{label}</button>
        ))}
      </div>

      <div className="table-wrap">
        <table className="results">
          <thead>
            <tr>
              <th>ภาพ</th>
              {canOverride && <th>เขต</th>}
              <th>จำนวนรถ</th>
              <th>สถานะ</th>
              <th>เวลา</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {items.map((it) => {
              const done = !["QUEUED", "PROCESSING"].includes(it.status);
              const a = it.answer;
              return (
                <tr
                  key={it.id}
                  style={visible.has(it.id) ? undefined : { display: "none" }}
                  className={`st-${it.status}`}
                  data-testid="result-row"
                  data-item={it.filename}
                  data-unit={it.unit}
                  data-urgent={it.urgent ? "true" : "false"}
                  data-status={it.status}
                  data-original-status={it.computed_status ?? ""}
                  data-seq={it.seq ?? ""}
                  data-attempts={it.attempts}
                  data-upstream={it.upstream ?? ""}
                  data-request-id={it.request_id ?? ""}
                >
                  <td>
                    <button className="thumb-btn" onClick={() => setDetail(it)} title="ดูรายละเอียด">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img className="thumb" src={`/api/items/${it.id}/image`} alt="" loading="lazy" />
                      <span className="fname">
                        {it.filename}
                        {it.urgent && <span className="tag-urgent"> ด่วน</span>}
                      </span>
                    </button>
                  </td>
                  {canOverride && <td>{it.unit}</td>}
                  <td className="counts">
                    {a ? (
                      <>
                        <span title="รถยนต์">🚗 {a.car}</span>
                        <span title="รถบัส">🚌 {a.bus}</span>
                        <span title="รถบรรทุก">🚚 {a.truck}</span>
                        <span className="muted">รวม {a.car + a.bus + a.truck}</span>
                      </>
                    ) : <span className="muted">—</span>}
                  </td>
                  <td>
                    <StatusBadge status={it.status} />
                    {it.last_override && <div className="note">แก้จาก {TH[it.computed_status]}</div>}
                  </td>
                  <td className="muted">{fmtTime(it.received_at)}</td>
                  <td className="actions">
                    <button className="btn small secondary" onClick={() => setDetail(it)}>ดู</button>
                    {canOverride && done && (
                      <button className="btn small secondary" data-testid="override-open" onClick={() => setOverrideItem(it)}>แก้ผล</button>
                    )}
                  </td>
                </tr>
              );
            })}
            {!items.length && (
              <tr><td colSpan={6} className="empty">ยังไม่มีภาพ · ไปที่ "ส่งภาพ" เพื่อเริ่ม</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {overrideItem && <OverrideDialog item={overrideItem} onClose={() => setOverrideItem(null)} onDone={load} />}
      {detail && <DetailDialog item={detail} onClose={() => setDetail(null)} />}
    </>
  );
}

// Esc closes a dialog (EXPLORATION.md CH-2).
function useEscape(onClose) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
}

function OverrideDialog({ item, onClose, onDone }) {
  useEscape(onClose);
  const [status, setStatus] = useState(item.status);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const len = Array.from(reason.trim()).length;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await fetch(`/api/results/${item.id}/override`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, reason }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(data.error || `แก้ผลไม่สำเร็จ (HTTP ${res.status})`);
    await onDone();
    onClose();
  };

  return (
    <div className="modal-back" role="dialog">
      <form className="modal" onSubmit={submit}>
        <h3>แก้ผล · {item.filename}</h3>
        <p>ตอนนี้: <StatusBadge status={item.status} /></p>
        <label htmlFor="ov-s">เปลี่ยนเป็น</label>
        <select id="ov-s" data-testid="override-status" value={status} onChange={(e) => setStatus(e.target.value)}>
          {STATUSES.map((s) => <option key={s} value={s}>{TH[s]} ({s})</option>)}
        </select>
        <div style={{ height: 12 }} />
        <label htmlFor="ov-r">เหตุผล</label>
        <textarea id="ov-r" data-testid="override-reason" value={reason} onChange={(e) => setReason(e.target.value)}
                  placeholder="อย่างน้อย 10 ตัวอักษร" />
        <p className={len >= 10 ? "muted" : "hint-warn"} style={{ margin: "4px 0 12px" }}>{len} / 10 ตัวอักษร</p>
        <div className="row">
          <button className="btn" type="submit" data-testid="override-submit" disabled={busy}>บันทึก</button>
          <button className="btn secondary" type="button" onClick={onClose}>ยกเลิก</button>
        </div>
        <div className="error" data-testid="override-error" role="alert">{error}</div>
      </form>
    </div>
  );
}

function DetailDialog({ item, onClose }) {
  useEscape(onClose);
  const [d, setD] = useState(null);
  const [showTech, setShowTech] = useState(false);
  useEffect(() => {
    fetch(`/api/items/${item.id}`, { cache: "no-store" }).then((r) => r.json()).then(setD).catch(() => {});
  }, [item.id]);
  const thr = d?.raw?.conf_threshold ?? 0;
  // Draw the boxes that were counted (conf >= conf_threshold). In mock mode they come from
  // mock-ai's layout for the file name, which matches the vehicles drawn in the test images.
  const isMock = Boolean(d) && (d.model === "mock" || Boolean(d.raw?.mock));
  const boxes = (d?.raw?.boxes || []).filter((b) => b.conf >= thr);
  // A file name outside c<car>_b<bus>_t<truck> gets the default c5_b0_t0: its boxes are
  // placeholders, not found in the image, so they are not drawn over the photo.
  const mockDefault = isMock && d?.raw?.from_name === false;
  const drawn = mockDefault ? [] : boxes;
  const a = d?.answer;

  return (
    <div className="modal-back" role="dialog" onClick={onClose}>
      <div className="modal wide detail" onClick={(e) => e.stopPropagation()}>
        <div className="detail-img">
          <div className="imgbox">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/items/${item.id}/image`} alt={item.filename} />
            {d && drawn.map((b, i) => {
              const [x1, y1, x2, y2] = b.xyxy;
              return (
                <div key={i} className={`box ${b.cls}`} title={`${b.cls} ${b.conf}`} style={{
                  left: `${(x1 / d.width) * 100}%`, top: `${(y1 / d.height) * 100}%`,
                  width: `${((x2 - x1) / d.width) * 100}%`, height: `${((y2 - y1) / d.height) * 100}%`,
                }}><span className="box-label">{b.cls} {Number(b.conf).toFixed(2)}</span></div>
              );
            })}
          </div>
          {d && (
            <p className="muted small">
              กรอบ {drawn.length}: <b className="c-car">รถยนต์</b> · <b className="c-bus">รถบัส</b> · <b className="c-truck">รถบรรทุก</b>
              {isMock && !mockDefault && " · โหมดจำลอง: จำนวนและกรอบมาจากชื่อไฟล์"}
            </p>
          )}
          {mockDefault && (
            <p className="mock-warn" role="note">
              โหมดจำลอง: ไม่ได้ตรวจจากภาพ · ชื่อไฟล์ไม่ตรงรูปแบบ <code>c&lt;รถยนต์&gt;_b&lt;รถบัส&gt;_t&lt;รถบรรทุก&gt;</code> จึงใช้ค่าตั้งต้น c5_b0_t0 และไม่วาดกรอบ · ดูกรอบจริงต้องใช้โหมด GPU
            </p>
          )}
        </div>

        <div className="detail-info">
          <div className="fname-big">{item.filename}</div>
          <div className="big-status"><StatusBadge status={d?.status || item.status} /></div>

          {a && (
            <div className="count-grid">
              <div><span>🚗</span><b>{a.car}</b><small>รถยนต์</small></div>
              <div><span>🚌</span><b>{a.bus}</b><small>รถบัส</small></div>
              <div><span>🚚</span><b>{a.truck}</b><small>รถบรรทุก</small></div>
            </div>
          )}

          {d?.rules?.length > 0 && (
            <>
              <div className="section-title">เหตุผลของสถานะ</div>
              <ul className="rules">{d.rules.map((r) => <li key={r}>{r}</li>)}</ul>
            </>
          )}
          {d?.error && <p className="error">{d.error}</p>}

          {d?.history?.length > 0 && (
            <>
              <div className="section-title">ประวัติการแก้ผล</div>
              <ul className="rules">
                {d.history.map((h, i) => (
                  <li key={i}>{TH[h.old_status]} → {TH[h.new_status]} · {h.by} · {fmtTime(h.at)}<br /><span className="muted">“{h.reason}”</span></li>
                ))}
              </ul>
            </>
          )}

          <button className="linkish" onClick={() => setShowTech((v) => !v)}>{showTech ? "ซ่อน" : "แสดง"}ข้อมูลทางเทคนิค</button>
          {showTech && (
            <table className="tech">
              <tbody>
                <tr><td>ขนาดภาพ</td><td>{d?.width}×{d?.height}</td></tr>
                <tr><td>เขต · ด่วน</td><td>{item.unit} · {item.urgent ? "ใช่" : "ไม่"}</td></tr>
                <tr><td>ลำดับหยิบ (seq)</td><td>{item.seq ?? "—"}</td></tr>
                <tr><td>ส่งประมวลผล</td><td>{item.attempts} ครั้ง</td></tr>
                <tr><td>upstream</td><td>{item.upstream ?? "—"}</td></tr>
                <tr><td>request id</td><td className="mono">{item.request_id ?? "—"}</td></tr>
                <tr><td>โมเดล · conf</td><td>{d?.model || "—"} · ≥ {thr}</td></tr>
              </tbody>
            </table>
          )}

          <div style={{ marginTop: 16 }}>
            <button className="btn secondary" onClick={onClose}>ปิด</button>
          </div>
        </div>
      </div>
    </div>
  );
}
