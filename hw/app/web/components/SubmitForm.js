"use client";
import { useRef, useState } from "react";

export default function SubmitForm() {
  const fileRef = useRef(null);
  const [urgent, setUrgent] = useState(false);
  const [count, setCount] = useState(0);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [busy, setBusy] = useState(false);

  const send = async (e) => {
    e.preventDefault();
    setError("");
    setOk("");
    const files = Array.from(fileRef.current?.files || []);
    const fd = new FormData();
    for (const f of files) fd.append("files", f, f.name);
    fd.append("urgent", urgent ? "true" : "false");
    setBusy(true);
    const res = await fetch("/api/batches", { method: "POST", body: fd });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      const retry = res.headers.get("Retry-After");
      setError((data.error || `ส่งไม่สำเร็จ (HTTP ${res.status})`) + (retry && !data.error ? ` · Retry-After ${retry}s` : ""));
      return;
    }
    setOk(`รับแล้ว ${data.n_items} ภาพ${data.urgent ? " (งานด่วน)" : ""} · ดูผลที่หน้า "ผลการนับ"`);
    if (fileRef.current) fileRef.current.value = "";
    setCount(0);
  };

  return (
    <form className="card" onSubmit={send}>
      <label htmlFor="files">เลือกภาพ</label>
      <input id="files" ref={fileRef} type="file" multiple accept=".jpg,.jpeg,.png,image/jpeg,image/png"
             data-testid="submit-files" onChange={(e) => setCount(e.target.files?.length || 0)} />
      <p className="muted" style={{ margin: "6px 0 14px" }}>เลือกแล้ว {count} ภาพ</p>
      <label className="row" style={{ fontWeight: 400 }}>
        <input type="checkbox" data-testid="submit-urgent" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} />
        งานด่วน (ภาพจากแยกที่มีรายงานอุบัติเหตุ · ไม่เกิน 5 ภาพ)
      </label>
      <div style={{ height: 14 }} />
      <button className="btn" type="submit" data-testid="submit-send" disabled={busy}>
        {busy ? "กำลังส่ง…" : "ส่งชุดภาพ"}
      </button>
      <div className="error" data-testid="submit-error" role="alert">{error}</div>
      {ok && <div className="success">{ok}</div>}
    </form>
  );
}
