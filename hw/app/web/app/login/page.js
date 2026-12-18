"use client";
import { useState } from "react";
import BuildStamp from "@/components/BuildStamp";

export default function LoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(data.error || "เข้าสู่ระบบไม่สำเร็จ");
    window.location.href = data.home;
  };

  return (
    <>
      <div className="login-wrap">
        <h1>RoadCount</h1>
        <p className="sub">ระบบนับรถจากภาพกล้องจราจร · ศูนย์ควบคุมจราจร</p>
        <form className="card" onSubmit={submit}>
          <label htmlFor="u">ชื่อผู้ใช้</label>
          <input id="u" type="text" data-testid="login-username" value={username}
                 onChange={(e) => setUsername(e.target.value)} autoComplete="username" />
          <div style={{ height: 12 }} />
          <label htmlFor="p">รหัสผ่าน</label>
          <input id="p" type="password" data-testid="login-password" value={password}
                 onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
          <div style={{ height: 16 }} />
          <button className="btn" type="submit" data-testid="login-submit" disabled={busy}>เข้าสู่ระบบ</button>
          <div className="error" data-testid="login-error" role="alert">{error}</div>
        </form>
      </div>
      <BuildStamp />
    </>
  );
}
