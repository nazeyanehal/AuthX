"use client";
import { useState, useEffect, useRef, useCallback } from "react";

const API = "http://localhost:8000";

// ─── Types ────────────────────────────────────────────────────────────────────
type RfidState = {
  esp32_connected: boolean; authenticated: boolean;
  doctor: string; uid: string; scan_date: string;
  scan_time: string; scan_epoch: number; last_event: string;
  deny_uid: string; deny_time: string; session_age_s: number;
};
type UploadResult = {
  id: number; original_url: string; watermarked_url: string;
  watermarked_filename: string; image_hash: string;
  metadata: Record<string, string>;
};
type VerifyResult = {
  status: "AUTHENTIC" | "TAMPERED";
  message: string; metadata: Record<string, string>;
};
type ImageRecord = {
  id: number; filename: string; wm_filename: string;
  timestamp: string; status: string; metadata: string;
  image_hash: string; has_original: boolean; has_watermarked: boolean;
};
type RfidCard = {
  id: number; uid: string; doctor_name: string;
  status: string; registered: string;
};
type AuditLog = {
  id: number; timestamp: string; event: string;
  detail: string; uid: string;
};
type SysStatus = {
  esp32: { ok: boolean; label: string };
  rfid:  { ok: boolean; label: string };
  rtc:   { ok: boolean; label: string };
  database: { ok: boolean; label: string };
  storage:  { ok: boolean; label: string };
  watermark:{ ok: boolean; label: string };
  uptime: string; version: string;
};

// ─── Tiny atoms ───────────────────────────────────────────────────────────────
function Dot({ state }: { state: "green" | "red" | "amber" | "muted" }) {
  return <span className={`dot dot-${state}`} />;
}

function MetaRow({ k, v }: { k: string; v: string }) {
  return (
    <div className="meta-row">
      <span className="meta-key">{k}</span>
      <span className="meta-val">{v || "—"}</span>
    </div>
  );
}

function parseMeta(s: string): Record<string, string> {
  try { return JSON.parse(s || "{}"); } catch { return {}; }
}

// ─── Confirmation modal ────────────────────────────────────────────────────────
function ConfirmModal({ name, onOk, onCancel }:
  { name: string; onOk: () => void; onCancel: () => void }) {
  return (
    <div className="modal-bg">
      <div className="modal animate-in">
        <div style={{ fontSize: 16, fontWeight: 700, color: "#f87171", marginBottom: 12 }}>
          Confirm Deletion
        </div>
        <p style={{ color: "var(--text-secondary)", fontSize: 13, lineHeight: 1.7, marginBottom: 20 }}>
          This will permanently remove the image record, the original file,
          and the watermarked file from disk.
        </p>
        <div className="mono" style={{ fontSize: 11, color: "var(--text-muted)",
          background: "rgba(7,9,15,0.6)", borderRadius: 6, padding: "8px 12px",
          marginBottom: 22, wordBreak: "break-all" }}>
          {name}
        </div>
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <button className="btn btn-ghost btn-sm" onClick={onCancel}>Cancel</button>
          <button className="btn btn-danger" onClick={onOk}
            style={{ padding: "8px 18px", fontSize: 13 }}>
            Delete permanently
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── System Locked overlay ────────────────────────────────────────────────────
function LockedOverlay({ rfid }: { rfid: RfidState }) {
  const [showDeny, setShowDeny] = useState(false);
  const [denyUid,  setDenyUid]  = useState("");

  // Watch deny_uid: when a new denied card comes in, show warning for 4 s
  useEffect(() => {
    if (rfid.deny_uid && rfid.deny_uid !== denyUid) {
      setDenyUid(rfid.deny_uid);
      setShowDeny(true);
      const t = setTimeout(() => setShowDeny(false), 4000);
      return () => clearTimeout(t);
    }
  }, [rfid.deny_uid]);

  return (
    <div className="lock-overlay">
      <div className="lock-icon-ring">🔐</div>

      <div style={{ textAlign: "center", display: "flex", flexDirection: "column", gap: 10 }}>
        <div className="lock-title">System Locked</div>
        <div style={{ color: "var(--text-secondary)", fontSize: 14 }}>
          Waiting for authentication…
        </div>
      </div>

      {/* DENY warning — shown for 4 s after unauthorized scan */}
      {showDeny ? (
        <div style={{
          background: "rgba(239,68,68,0.09)",
          border: "1px solid rgba(239,68,68,0.35)",
          borderRadius: "var(--radius)",
          padding: "18px 28px",
          textAlign: "center",
          maxWidth: 380,
          animation: "fadeIn 0.2s ease",
        }}>
          <div style={{ fontSize: 18, marginBottom: 8 }}>🚫</div>
          <div style={{ fontWeight: 700, fontSize: 14, color: "var(--red)",
            letterSpacing: "0.06em", marginBottom: 6 }}>
            ACCESS DENIED
          </div>
          <div style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 6 }}>
            Unknown RFID Card
          </div>
          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
            Please use an authorized RFID card.
          </div>
        </div>
      ) : (
        <div className="lock-card">
          <p style={{ color: "var(--text-secondary)", fontSize: 13 }}>
            Please scan an authorized RFID card to access the workstation.
          </p>
          <p style={{ color: "var(--text-muted)", fontSize: 12, marginTop: 10 }}>
            Ensure the ESP32 is connected via USB and the backend is running.
          </p>
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span className={`dot ${showDeny ? "dot-red" : "dot-muted"}`}
          style={{ animation: "none" }} />
        <span style={{ fontSize: 12, color: showDeny ? "var(--red)" : "var(--text-muted)",
          letterSpacing: "0.05em" }}>
          {showDeny ? "UNAUTHORIZED CARD DETECTED" : "AUTHENTICATION REQUIRED"}
        </span>
      </div>
    </div>
  );
}

// ─── Hardware Status panel ─────────────────────────────────────────────────────
function HardwarePanel({ rfid }: { rfid: RfidState }) {
  return (
    <div className="panel animate-in">
      <div className="panel-header">
        <Dot state={rfid.esp32_connected ? "green" : "red"} />
        <span className="label">Hardware Status</span>
        <span style={{ marginLeft: "auto", fontSize: 11, color: "var(--text-muted)" }}>
          ESP32-WROOM-32D · RC522 · DS3231
        </span>
      </div>
      <div className="panel-body" style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>

        {/* ESP32 connection */}
        <div className={`status-card ${rfid.esp32_connected ? "status-card-ok" : "status-card-err"}`}
          style={{ flex: "1 1 180px" }}>
          <Dot state={rfid.esp32_connected ? "green" : "red"} />
          <div>
            <div style={{ fontWeight: 700, fontSize: 13,
              color: rfid.esp32_connected ? "var(--green)" : "var(--red)" }}>
              {rfid.esp32_connected ? "ESP32 Online" : "ESP32 Offline"}
            </div>
            <div className="sublabel" style={{ marginTop: 3 }}>
              {rfid.esp32_connected ? "USB Serial active" : "Connect USB and start backend"}
            </div>
          </div>
        </div>

        {/* RFID auth */}
        <div className={`status-card ${rfid.authenticated ? "status-card-ok" : "status-card-err"}`}
          style={{ flex: "1 1 180px" }}>
          <Dot state={rfid.authenticated ? "green" : "red"} />
          <div>
            <div style={{ fontWeight: 700, fontSize: 13,
              color: rfid.authenticated ? "var(--green)" : "var(--red)" }}>
              {rfid.authenticated ? "Access Granted" : "Awaiting Scan"}
            </div>
            <div className="sublabel" style={{ marginTop: 3 }}>
              {rfid.authenticated ? "RFID verified" : "Scan the authorized card"}
            </div>
          </div>
        </div>

        {/* Session info */}
        {rfid.authenticated && (
          <div className="status-card status-card-ok"
            style={{ flex: "2 1 280px", flexDirection: "column", alignItems: "flex-start", gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between",
              alignItems: "center", width: "100%" }}>
              <div className="label">Active Session</div>
              {rfid.session_age_s > 0 && (
                <span style={{ fontSize: 10, color: "var(--text-muted)", letterSpacing: "0.04em" }}>
                  {rfid.session_age_s < 60
                    ? `${rfid.session_age_s}s ago`
                    : `${Math.floor(rfid.session_age_s / 60)}m ago`}
                </span>
              )}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 0, width: "100%" }}>
              <MetaRow k="Physician"  v={rfid.doctor} />
              <MetaRow k="Auth Date"  v={rfid.scan_date} />
              <MetaRow k="Auth Time"  v={rfid.scan_time} />
            </div>
            <div style={{ fontSize: 10, color: "var(--text-muted)", marginTop: 2 }}>
              Timestamp from DS3231 RTC via ESP32 Serial
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Upload & Embed section ────────────────────────────────────────────────────
function UploadPanel({ rfid, onResult, onRefresh }:
  { rfid: RfidState; onResult: (r: UploadResult) => void; onRefresh: () => void }) {
  const fileRef               = useRef<HTMLInputElement>(null);
  const [file, setFile]       = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState("");
  const [meta, setMeta] = useState({
    doctor_name: "DR. BOB", patient_id: "P-1001", patient_name: "John Doe",
    age: "45", gender: "Male", disease: "Pneumonia", notes: "Routine chest X-ray",
  });

  useEffect(() => {
    if (rfid.doctor) setMeta(m => ({ ...m, doctor_name: rfid.doctor }));
  }, [rfid.doctor]);

  function handleFile(f: File) {
    setFile(f); setError("");
    const url = URL.createObjectURL(f);
    setPreview(url);
  }

  async function upload() {
    if (!file) return;
    setLoading(true); setError("");
    const form = new FormData();
    form.append("file", file);
    Object.entries(meta).forEach(([k, v]) => form.append(k, v));
    try {
      const res = await fetch(`${API}/upload`, { method: "POST", body: form });
      if (!res.ok) throw new Error((await res.json()).detail || "Upload failed");
      const data: UploadResult = await res.json();
      onResult(data); onRefresh();
      // Notify ESP32 hardware
      const nf = new FormData();
      nf.append("patient_id", meta.patient_id);
      nf.append("scan_time", data.metadata.time || "");
      fetch(`${API}/rfid/notify`, { method: "POST", body: nf }).catch(() => {});
    } catch (e: any) { setError(e.message); }
    setLoading(false);
  }

  const locked = !rfid.authenticated;

  return (
    <div className="panel animate-in" style={{ opacity: locked ? 0.45 : 1,
      pointerEvents: locked ? "none" : "auto" }}>
      <div className="panel-header">
        <span style={{ fontSize: 15 }}>🔬</span>
        <span className="label">Image Upload &amp; Watermark Embedding</span>
        {locked && <span className="badge badge-red" style={{ marginLeft: "auto" }}>Locked</span>}
      </div>
      <div className="panel-body" style={{ display: "flex", gap: 22, flexWrap: "wrap" }}>

        {/* Dropzone + action */}
        <div style={{ flex: "1 1 280px", display: "flex", flexDirection: "column", gap: 12 }}>
          <div
            className={`dropzone ${preview ? "has-file" : ""} ${dragging ? "dragging" : ""}`}
            onDrop={e => { e.preventDefault(); setDragging(false); const f = e.dataTransfer.files[0]; if (f) handleFile(f); }}
            onDragOver={e => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onClick={() => fileRef.current?.click()}
          >
            {preview ? (
              <img src={preview} alt="preview" className="img-preview"
                style={{ maxHeight: 210, cursor: "pointer" }} />
            ) : (
              <>
                <div style={{ fontSize: 40, opacity: 0.25, marginBottom: 4 }}>🩻</div>
                <div style={{ fontWeight: 600, fontSize: 13, color: "var(--text-secondary)" }}>
                  Drop medical image here
                </div>
                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  X-ray · MRI · CT scan · DICOM preview
                </div>
                <div style={{ fontSize: 11, color: "var(--accent-bright)", marginTop: 4 }}>
                  or click to browse
                </div>
              </>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/*" style={{ display: "none" }}
            onChange={e => e.target.files?.[0] && handleFile(e.target.files[0])} />

          {file && (
            <div className="sublabel mono" style={{ fontSize: 11 }}>
              {file.name} &nbsp;·&nbsp; {(file.size / 1024).toFixed(1)} KB
            </div>
          )}
          {error && <div className="alert-err">⚠ {error}</div>}

          <button className="btn btn-primary" onClick={upload}
            disabled={!file || loading} style={{ width: "100%" }}>
            {loading
              ? <><span style={{ opacity: 0.7 }}>⏳</span> Embedding watermark…</>
              : <><span>⬆</span> Upload &amp; Embed Watermark</>}
          </button>

          <div className="sublabel" style={{ lineHeight: 1.6 }}>
            Date &amp; time are injected from the DS3231 RTC via your authenticated RFID session.
          </div>
        </div>

        {/* Metadata form */}
        <div style={{ flex: "1 1 260px", display: "flex", flexDirection: "column", gap: 11 }}>
          <div className="label" style={{ marginBottom: 2 }}>Watermark Payload</div>

          {([
            ["doctor_name",  "Physician"],
            ["patient_id",   "Patient ID"],
            ["patient_name", "Patient Name"],
            ["age",          "Age"],
            ["gender",       "Gender"],
            ["disease",      "Diagnosis / Finding"],
            ["notes",        "Clinical Notes"],
          ] as [keyof typeof meta, string][]).map(([key, lbl]) => (
            <div key={key}>
              <label className="field-label">{lbl}</label>
              <input className={`input ${key === "doctor_name" ? "mono-input" : ""}`}
                value={meta[key]}
                readOnly={key === "doctor_name"}
                onChange={e => setMeta(m => ({ ...m, [key]: e.target.value }))}
                placeholder={lbl}
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── Watermark result panel ────────────────────────────────────────────────────
function WatermarkResultPanel({ result, onVerify }: { result: UploadResult; onVerify: (url: string, filename: string) => void }) {
  const dlRef = useRef<HTMLAnchorElement>(null);

  async function download() {
    try {
      const res  = await fetch(`${API}${result.watermarked_url}`);
      const blob = await res.blob();
      const url  = URL.createObjectURL(blob);
      const a    = dlRef.current!;
      a.href = url; a.download = result.watermarked_filename; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { window.open(`${API}${result.watermarked_url}`, "_blank"); }
  }

  return (
    <div className="panel animate-in">
      <div className="panel-header">
        <span style={{ fontSize: 15 }}>🔏</span>
        <span className="label">Watermark Result</span>
        <span className="mono" style={{ marginLeft: "auto", fontSize: 10,
          color: "var(--text-muted)" }}>
          SHA-256 · {result.image_hash}
        </span>
      </div>
      <div className="panel-body" style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>

        {/* Original */}
        <div style={{ flex: "1 1 200px" }}>
          <div className="label" style={{ marginBottom: 8 }}>Original</div>
          <img src={`${API}${result.original_url}`} alt="original" className="img-preview" />
        </div>

        {/* Watermarked */}
        <div style={{ flex: "1 1 200px", display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span className="label">Watermarked</span>
            <span className="badge badge-blue">Invisible WM</span>
          </div>
          <img src={`${API}${result.watermarked_url}`} alt="watermarked" className="img-preview" />
          <a ref={dlRef} style={{ display: "none" }} />
          <button className="btn btn-primary btn-sm" onClick={download} style={{ width: "100%" }}>
            ⬇ Download Watermarked Image
          </button>
          <button className="btn btn-ghost btn-sm"
            onClick={() => onVerify(result.watermarked_url, result.watermarked_filename)}
            style={{ width: "100%" }}>
            🔎 Verify This Image
          </button>
          <div className="sublabel" style={{ fontSize: 10, lineHeight: 1.5 }}>
            Saved as PNG — lossless format preserves watermark exactly.
          </div>
        </div>

        {/* Embedded metadata */}
        <div style={{
          flex: "1 1 220px",
          background: "rgba(7,9,15,0.4)",
          border: "1px solid var(--border-subtle)",
          borderRadius: "var(--radius)", padding: 16,
          display: "flex", flexDirection: "column", gap: 0,
        }}>
          <div className="label" style={{ marginBottom: 10 }}>Embedded Payload</div>
          {Object.entries(result.metadata).map(([k, v]) => (
            <MetaRow key={k} k={k.replace(/_/g, " ")} v={v} />
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── Verification panel ────────────────────────────────────────────────────────
function VerifyPanel({ rfid, preloadUrl, preloadName }: { rfid: RfidState; preloadUrl?: string; preloadName?: string }) {
  const fileRef               = useRef<HTMLInputElement>(null);
  const [file, setFile]       = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult]   = useState<VerifyResult | null>(null);
  const [error, setError]     = useState("");
  const locked = !rfid.authenticated;

  // When the WatermarkResult panel triggers "Verify This Image",
  // fetch the watermarked file from the server and load it automatically.
  useEffect(() => {
    if (!preloadUrl || !preloadName) return;
    setResult(null); setError("");
    fetch(`${API}${preloadUrl}`)
      .then(r => r.blob())
      .then(blob => {
        const f = new File([blob], preloadName, { type: blob.type || "image/png" });
        setFile(f);
      })
      .catch(() => setError("Could not load watermarked image for verification."));
  }, [preloadUrl, preloadName]);

  async function verify() {
    if (!file) return;
    setLoading(true); setError(""); setResult(null);
    const form = new FormData(); form.append("file", file);
    try {
      const res = await fetch(`${API}/verify`, { method: "POST", body: form });
      if (!res.ok) throw new Error((await res.json()).detail || "Verification failed");
      setResult(await res.json());
    } catch (e: any) { setError(e.message); }
    setLoading(false);
  }

  return (
    <div className="panel animate-in" style={{ opacity: locked ? 0.45 : 1,
      pointerEvents: locked ? "none" : "auto" }}>
      <div className="panel-header">
        <span style={{ fontSize: 15 }}>🛡</span>
        <span className="label">Watermark Verification</span>
        {locked && <span className="badge badge-red" style={{ marginLeft: "auto" }}>Locked</span>}
      </div>
      <div className="panel-body" style={{ display: "flex", gap: 22, flexWrap: "wrap",
        alignItems: "flex-start" }}>

        <div style={{ flex: "1 1 230px", display: "flex", flexDirection: "column", gap: 12 }}>
          <div className="sublabel">
            Upload any image to extract and validate its embedded watermark.
          </div>
          <div className={`dropzone ${file ? "has-file" : ""}`}
            onClick={() => fileRef.current?.click()}>
            <div style={{ fontSize: 36, opacity: 0.2, marginBottom: 6 }}>🔍</div>
            <div style={{ fontWeight: 600, fontSize: 13, color: "var(--text-secondary)" }}>
              {file ? file.name : "Select image to verify"}
            </div>
            {!file && <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
              Click to browse
            </div>}
          </div>
          <input ref={fileRef} type="file" accept="image/*" style={{ display: "none" }}
            onChange={e => { const f = e.target.files?.[0];
              if (f) { setFile(f); setResult(null); setError(""); }}} />
          {error && <div className="alert-err">⚠ {error}</div>}
          <button className="btn btn-primary" onClick={verify}
            disabled={!file || loading} style={{ width: "100%" }}>
            {loading ? "⏳ Verifying…" : "🔎 Verify Watermark"}
          </button>
        </div>

        {result && (
          <div style={{ flex: "2 1 320px", display: "flex",
            flexDirection: "column", gap: 14 }} className="animate-in">
            <div className={`verdict ${
              result.status === "AUTHENTIC" ? "verdict-authentic" : "verdict-tampered"}`}>
              <span style={{ fontSize: 48, lineHeight: 1 }}>
                {result.status === "AUTHENTIC" ? "✅" : "❌"}
              </span>
              <div>
                <div style={{
                  fontSize: 28, fontWeight: 900, letterSpacing: "0.05em",
                  fontFamily: "monospace", lineHeight: 1,
                  color: result.status === "AUTHENTIC" ? "var(--green)" : "var(--red)",
                }}>
                  {result.status}
                </div>
                <div className="sublabel" style={{ marginTop: 6, maxWidth: 320 }}>
                  {result.message}
                </div>
              </div>
            </div>

            {result.status === "AUTHENTIC" && Object.keys(result.metadata).length > 0 && (
              <div style={{ background: "rgba(7,9,15,0.4)",
                border: "1px solid var(--border-subtle)",
                borderRadius: "var(--radius)", padding: 16 }}>
                <div className="label" style={{ marginBottom: 10 }}>Extracted Payload</div>
                {Object.entries(result.metadata).map(([k, v]) => (
                  <MetaRow key={k} k={k.replace(/_/g, " ")} v={String(v)} />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Gallery tab content ───────────────────────────────────────────────────────
function GalleryContent({ records, onDelete }:
  { records: ImageRecord[]; onDelete: (id: number, name: string) => void }) {
  const dlRef = useRef<HTMLAnchorElement>(null);
  const [confirmId, setConfirmId]     = useState<number | null>(null);
  const [confirmName, setConfirmName] = useState("");

  const watermarked = records.filter(r => r.status === "WATERMARKED" && r.has_watermarked);

  async function download(url: string, filename: string) {
    try {
      const res  = await fetch(`${API}${url}`);
      const blob = await res.blob();
      const a    = dlRef.current!;
      a.href = URL.createObjectURL(blob); a.download = filename; a.click();
    } catch { window.open(`${API}${url}`, "_blank"); }
  }

  if (watermarked.length === 0) {
    return (
      <div style={{ padding: "48px 20px", textAlign: "center",
        color: "var(--text-muted)", fontSize: 13 }}>
        No watermarked images yet. Upload an image from the Workspace tab.
      </div>
    );
  }

  return (
    <>
      <a ref={dlRef} style={{ display: "none" }} />
      {confirmId !== null && (
        <ConfirmModal name={confirmName}
          onOk={() => { onDelete(confirmId!, confirmName); setConfirmId(null); }}
          onCancel={() => setConfirmId(null)} />
      )}
      <div style={{ padding: 20, display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))", gap: 14 }}>
        {watermarked.map(r => {
          const meta = parseMeta(r.metadata);
          return (
            <div key={r.id} className="img-card animate-in">
              <div style={{ background: "#04060c", height: 155, overflow: "hidden",
                display: "flex", alignItems: "center", justifyContent: "center" }}>
                <img src={`${API}/watermarked/${r.wm_filename}`} alt="wm"
                  style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              </div>
              <div style={{ padding: "12px 14px", display: "flex",
                flexDirection: "column", gap: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between",
                  alignItems: "center" }}>
                  <span className="badge badge-blue">Watermarked</span>
                  <span className="mono" style={{ fontSize: 10, color: "var(--text-muted)" }}>
                    {r.timestamp.slice(0, 10)}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                  <span style={{ color: "var(--text-muted)" }}>Patient: </span>
                  {meta.patient_id || "—"}
                </div>
                <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                  <span style={{ color: "var(--text-muted)" }}>Physician: </span>
                  {meta.doctor || "—"}
                </div>
                <div style={{ display: "flex", gap: 6, marginTop: 2 }}>
                  <button className="btn btn-ghost btn-sm" style={{ flex: 1 }}
                    onClick={() => download(`/watermarked/${r.wm_filename}`, r.wm_filename)}>
                    ⬇ Download
                  </button>
                  <button className="btn btn-danger btn-sm"
                    onClick={() => { setConfirmId(r.id); setConfirmName(r.filename); }}>
                    🗑
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

// ─── History tab content ───────────────────────────────────────────────────────
function HistoryContent({ records, onDelete }:
  { records: ImageRecord[]; onDelete: (id: number, name: string) => void }) {
  const [confirmId, setConfirmId]     = useState<number | null>(null);
  const [confirmName, setConfirmName] = useState("");

  return (
    <>
      {confirmId !== null && (
        <ConfirmModal name={confirmName}
          onOk={() => { onDelete(confirmId!, confirmName); setConfirmId(null); }}
          onCancel={() => setConfirmId(null)} />
      )}
      <div style={{ overflowX: "auto" }}>
        <table className="tbl">
          <thead>
            <tr>
              <th>#</th>
              <th>Filename</th>
              <th>Patient ID</th>
              <th>Timestamp</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {records.length === 0 ? (
              <tr><td colSpan={6} style={{ textAlign: "center",
                color: "var(--text-muted)", padding: "32px 16px" }}>
                No records found.
              </td></tr>
            ) : records.map(r => {
              const meta = parseMeta(r.metadata);
              const badge =
                r.status === "WATERMARKED" ? "badge-blue"
                : r.status === "AUTHENTIC"  ? "badge-green"
                :                             "badge-red";
              return (
                <tr key={r.id}>
                  <td className="mono" style={{ color: "var(--text-muted)", fontSize: 12 }}>
                    {r.id}
                  </td>
                  <td className="mono" style={{ fontSize: 11, maxWidth: 220,
                    overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {r.filename}
                  </td>
                  <td style={{ color: "var(--text-primary)" }}>
                    {meta.patient_id || "—"}
                  </td>
                  <td className="mono" style={{ fontSize: 11,
                    color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                    {r.timestamp}
                  </td>
                  <td>
                    <span className={`badge ${badge}`}>{r.status}</span>
                  </td>
                  <td>
                    <button className="btn btn-danger btn-sm"
                      onClick={() => { setConfirmId(r.id); setConfirmName(r.filename); }}>
                      Delete
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

// ─── RFID Management tab content ──────────────────────────────────────────────
function RfidContent() {
  const [cards, setCards]   = useState<RfidCard[]>([]);
  const [newUid, setNewUid] = useState("");
  const [newDoc, setNewDoc] = useState("");
  const [msg, setMsg]       = useState("");
  const [err, setErr]       = useState("");

  const load = useCallback(async () => {
    try {
      const d = await fetch(`${API}/rfid/cards`).then(r => r.json());
      setCards(d.cards || []);
    } catch {}
  }, []);
  useEffect(() => { load(); }, [load]);

  async function addCard() {
    if (!newUid.trim() || !newDoc.trim()) { setErr("UID and physician name are required."); return; }
    setErr(""); setMsg("");
    const form = new FormData();
    form.append("uid", newUid); form.append("doctor_name", newDoc);
    const d = await fetch(`${API}/rfid/cards`, { method: "POST", body: form }).then(r => r.json());
    if (d.success) { setMsg(`Card ${newUid.toUpperCase()} registered.`); setNewUid(""); setNewDoc(""); load(); }
    else setErr(d.reason || "Failed to register card.");
  }

  async function removeCard(uid: string) {
    const d = await fetch(`${API}/rfid/cards/${encodeURIComponent(uid)}`,
      { method: "DELETE" }).then(r => r.json());
    if (d.success) { setMsg(`Card removed.`); load(); }
    else setErr(d.reason || "Failed.");
  }

  return (
    <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 20 }}>
      <div className="label">Registered Cards</div>
      <table className="tbl">
        <thead>
          <tr><th>UID</th><th>Physician</th><th>Status</th><th>Registered</th><th></th></tr>
        </thead>
        <tbody>
          {cards.map(c => (
            <tr key={c.uid}>
              <td className="mono" style={{ color: "var(--accent-bright)", letterSpacing: "0.06em" }}>
                {c.uid}
              </td>
              <td style={{ color: "var(--text-primary)", fontWeight: 500 }}>{c.doctor_name}</td>
              <td><span className="badge badge-green">{c.status}</span></td>
              <td className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
                {c.registered.slice(0, 10)}
              </td>
              <td>
                {c.uid === "C2 28 8A 04"
                  ? <span className="sublabel">Primary card</span>
                  : <button className="btn btn-danger btn-sm"
                      onClick={() => removeCard(c.uid)}>Remove</button>
                }
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div style={{ background: "rgba(7,9,15,0.4)", border: "1px solid var(--border-subtle)",
        borderRadius: "var(--radius)", padding: 18 }}>
        <div className="label" style={{ marginBottom: 14 }}>Register New Card</div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
          <div style={{ flex: "1 1 160px" }}>
            <label className="field-label">Card UID</label>
            <input className="input mono-input" value={newUid}
              onChange={e => setNewUid(e.target.value.toUpperCase())}
              placeholder="AB CD EF 01" />
          </div>
          <div style={{ flex: "1 1 160px" }}>
            <label className="field-label">Physician Name</label>
            <input className="input" value={newDoc}
              onChange={e => setNewDoc(e.target.value.toUpperCase())}
              placeholder="DR. NAME" />
          </div>
          <button className="btn btn-primary" onClick={addCard}>+ Register Card</button>
        </div>
        {err && <div className="alert-err" style={{ marginTop: 12 }}>⚠ {err}</div>}
        {msg && <div className="alert-ok"  style={{ marginTop: 12 }}>✓ {msg}</div>}
      </div>
      <div className="sublabel" style={{ lineHeight: 1.75 }}>
        To find a card's UID: scan it while the ESP32 is connected and watch the
        Arduino IDE Serial Monitor — the UID is printed on every scan event.
        Cards registered here are immediately authorized without reflashing the firmware.
      </div>
    </div>
  );
}

// ─── Audit Log tab content ─────────────────────────────────────────────────────
const EVENT_COLOR: Record<string, string> = {
  SYSTEM_START:    "#a78bfa",
  IMAGE_UPLOADED:  "var(--accent-bright)",
  IMAGE_VERIFIED:  "var(--green)",
  IMAGE_DELETED:   "var(--red)",
  RFID_REGISTERED: "var(--amber)",
  RFID_REMOVED:    "#f87171",
  WM_NOTIFY_SENT:  "#06b6d4",
};

function AuditContent({ logs }: { logs: AuditLog[] }) {
  return (
    <div style={{ overflowX: "auto" }}>
      <table className="tbl">
        <thead>
          <tr><th>#</th><th>Timestamp</th><th>Event</th><th>Detail</th><th>Card UID</th></tr>
        </thead>
        <tbody>
          {logs.length === 0 ? (
            <tr><td colSpan={5} style={{ textAlign: "center",
              color: "var(--text-muted)", padding: "32px 16px" }}>
              No events recorded yet.
            </td></tr>
          ) : logs.map(l => (
            <tr key={l.id}>
              <td className="mono" style={{ color: "var(--text-muted)", fontSize: 11 }}>{l.id}</td>
              <td className="mono" style={{ fontSize: 11, color: "var(--text-muted)",
                whiteSpace: "nowrap" }}>{l.timestamp}</td>
              <td>
                <span className="mono" style={{ fontSize: 11, fontWeight: 700,
                  color: EVENT_COLOR[l.event] || "var(--text-secondary)", letterSpacing: "0.04em" }}>
                  {l.event}
                </span>
              </td>
              <td style={{ color: "var(--text-secondary)", fontSize: 12, maxWidth: 300,
                overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {l.detail}
              </td>
              <td className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
                {l.uid || "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ─── System Status tab content ─────────────────────────────────────────────────
function SystemContent({ status }: { status: SysStatus | null }) {
  if (!status) return (
    <div style={{ padding: "48px 20px", textAlign: "center",
      color: "var(--text-muted)", fontSize: 13 }}>
      Loading system status…
    </div>
  );

  const items = [
    { key: "esp32",     icon: "📡", label: "ESP32 Controller"   },
    { key: "rfid",      icon: "🪪", label: "RFID Authentication" },
    { key: "rtc",       icon: "🕐", label: "DS3231 RTC Module"  },
    { key: "database",  icon: "🗄", label: "SQLite Database"    },
    { key: "storage",   icon: "💾", label: "Storage Layer"      },
    { key: "watermark", icon: "🔏", label: "Watermark Engine"   },
  ] as const;

  return (
    <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(250px, 1fr))", gap: 10 }}>
        {items.map(({ key, icon, label }) => {
          const s = status[key] as { ok: boolean; label: string };
          return (
            <div key={key}
              className={`status-card ${s.ok ? "status-card-ok" : "status-card-err"}`}>
              <span style={{ fontSize: 20 }}>{icon}</span>
              <div>
                <div style={{ fontWeight: 600, fontSize: 13,
                  color: s.ok ? "var(--green)" : "var(--red)" }}>{label}</div>
                <div className="sublabel" style={{ marginTop: 3 }}>{s.label}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Info bar */}
      <div style={{
        background: "rgba(7,9,15,0.5)",
        border: "1px solid var(--border-subtle)",
        borderRadius: "var(--radius)", padding: "16px 20px",
        display: "flex", gap: 32, flexWrap: "wrap",
      }}>
        {[
          { label: "Uptime",  val: status.uptime,    mono: true  },
          { label: "Version", val: `AuthX ${status.version}`, mono: true },
          { label: "Storage", val: status.storage?.label?.includes("Supabase")
              ? "Supabase active" : "Local storage only", mono: false },
        ].map(({ label, val, mono }) => (
          <div key={label}>
            <div className="label" style={{ marginBottom: 4 }}>{label}</div>
            <div style={{ fontSize: 14, fontWeight: 600, color: "var(--accent-bright)",
              fontFamily: mono ? "monospace" : "inherit" }}>{val}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Main Page ─────────────────────────────────────────────────────────────────
const TABS = [
  { id: "workspace", label: "Workspace",   icon: "🔬" },
  { id: "gallery",   label: "Gallery",     icon: "🖼"  },
  { id: "history",   label: "History",     icon: "📋" },
  { id: "rfid",      label: "RFID Mgmt",   icon: "🪪" },
  { id: "audit",     label: "Audit Log",   icon: "📜" },
  { id: "system",    label: "System",      icon: "⚙"  },
] as const;
type TabId = typeof TABS[number]["id"];

export default function Page() {
  const [rfid, setRfid]         = useState<RfidState>({
    esp32_connected: false, authenticated: false,
    doctor: "", uid: "", scan_date: "", scan_time: "",
    scan_epoch: 0, last_event: "",
    deny_uid: "", deny_time: "", session_age_s: 0,
  });
  const [tab, setTab]           = useState<TabId>("workspace");
  const [uploadResult, setUploadResult] = useState<UploadResult | null>(null);
  const [verifyPreloadUrl,  setVerifyPreloadUrl]  = useState<string>("");
  const [verifyPreloadName, setVerifyPreloadName] = useState<string>("");
  const [records, setRecords]   = useState<ImageRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [sysStatus, setSysStatus] = useState<SysStatus | null>(null);
  const [histKey, setHistKey]   = useState(0);

  // Poll RFID status every 2 s
  useEffect(() => {
    async function poll() {
      try {
        const r = await fetch(`${API}/rfid/status`,
          { signal: AbortSignal.timeout(1800) });
        if (r.ok) setRfid(await r.json());
      } catch {}
    }
    poll();
    const id = setInterval(poll, 2000);
    return () => clearInterval(id);
  }, []);

  // Load history whenever histKey changes
  const loadRecords = useCallback(async () => {
    try {
      const d = await fetch(`${API}/history`).then(r => r.json());
      setRecords(d.records || []);
    } catch {}
  }, []);
  useEffect(() => { loadRecords(); }, [histKey, loadRecords]);

  // Load audit when tab is active
  useEffect(() => {
    if (tab !== "audit") return;
    fetch(`${API}/audit`).then(r => r.json())
      .then(d => setAuditLogs(d.logs || [])).catch(() => {});
  }, [tab, histKey]);

  // Load system status when tab is active
  useEffect(() => {
    if (tab !== "system") return;
    fetch(`${API}/status`).then(r => r.json())
      .then(d => setSysStatus(d)).catch(() => {});
  }, [tab]);

  async function handleDelete(id: number) {
    try {
      await fetch(`${API}/images/${id}`, { method: "DELETE" });
      setHistKey(k => k + 1);
    } catch {}
  }

  return (
    <div style={{ minHeight: "100vh", position: "relative", zIndex: 1 }}>
      {!rfid.authenticated && <LockedOverlay rfid={rfid} />}

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <header style={{
        position: "sticky", top: 0, zIndex: 300,
        height: 56,
        background: "rgba(7, 9, 15, 0.96)",
        backdropFilter: "blur(16px)",
        borderBottom: "1px solid var(--border)",
        display: "flex", alignItems: "center",
        padding: "0 24px", gap: 0,
      }}>
        {/* Logo block — fixed width so it never overlaps nav */}
        <div style={{ display: "flex", alignItems: "center", gap: 10,
          minWidth: 140, flexShrink: 0 }}>
          <div style={{
            width: 30, height: 30, borderRadius: 8, flexShrink: 0,
            background: "linear-gradient(135deg, #1d4ed8 0%, #2563eb 100%)",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 15, boxShadow: "0 2px 8px rgba(37,99,235,0.35)",
          }}>🏥</div>
          <div style={{ lineHeight: 1 }}>
            <div style={{ fontWeight: 800, fontSize: 15, letterSpacing: "0.04em",
              color: "var(--text-primary)" }}>
              AUTH<span style={{ color: "#3b82f6" }}>X</span>
            </div>
            <div style={{ fontSize: 9, color: "var(--text-muted)", letterSpacing: "0.1em",
              textTransform: "uppercase", marginTop: 1 }}>
              Medical Imaging
            </div>
          </div>
        </div>

        {/* Spacer */}
        <div style={{ flex: 1 }} />

        {/* Status indicators */}
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          {/* ESP32 */}
          <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
            <Dot state={rfid.esp32_connected ? "green" : "red"} />
            <span style={{ fontSize: 11, letterSpacing: "0.04em",
              color: rfid.esp32_connected ? "var(--green)" : "var(--text-muted)" }}>
              {rfid.esp32_connected ? "ESP32" : "Offline"}
            </span>
          </div>

          <div style={{ width: 1, height: 18,
            background: "rgba(255,255,255,0.06)" }} />

          {/* Auth */}
          <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
            <Dot state={rfid.authenticated ? "green" : "red"} />
            <span style={{ fontSize: 11, letterSpacing: "0.04em",
              color: rfid.authenticated ? "var(--green)" : "#ef4444" }}>
              {rfid.authenticated ? rfid.doctor : "Unauthenticated"}
            </span>
          </div>

          <div style={{ width: 1, height: 18,
            background: "rgba(255,255,255,0.06)" }} />

          <span style={{ fontSize: 10, color: "var(--text-muted)",
            letterSpacing: "0.06em" }}>
            v3.0
          </span>
        </div>
      </header>

      {/* ── Tab bar ─────────────────────────────────────────────────────────── */}
      <div style={{
        position: "sticky", top: 56, zIndex: 200,
        background: "rgba(10, 14, 22, 0.98)",
        backdropFilter: "blur(12px)",
        borderBottom: "1px solid var(--border-subtle)",
      }}>
        <div className="tabbar">
          {TABS.map(t => (
            <button key={t.id}
              className={`tabitem ${tab === t.id ? "active" : ""}`}
              onClick={() => setTab(t.id)}>
              <span style={{ fontSize: 13 }}>{t.icon}</span>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* ── Main content ─────────────────────────────────────────────────────── */}
      <main style={{
        maxWidth: 1100, margin: "0 auto",
        padding: "22px 16px 40px",
        display: "flex", flexDirection: "column", gap: 16,
      }}>
        {/* Hardware panel — always visible */}
        <HardwarePanel rfid={rfid} />

        {/* Workspace */}
        {tab === "workspace" && <>
          <UploadPanel rfid={rfid}
            onResult={r => { setUploadResult(r); setHistKey(k => k + 1); }}
            onRefresh={() => setHistKey(k => k + 1)} />
          {uploadResult && <WatermarkResultPanel result={uploadResult}
          onVerify={(url, name) => { setVerifyPreloadUrl(url); setVerifyPreloadName(name); }} />}
          <VerifyPanel rfid={rfid} preloadUrl={verifyPreloadUrl} preloadName={verifyPreloadName} />
        </>}

        {/* Gallery */}
        {tab === "gallery" && (
          <div className="panel animate-in">
            <div className="panel-header">
              <span style={{ fontSize: 15 }}>🖼</span>
              <span className="label">Image Gallery</span>
              <span style={{ marginLeft: "auto", fontSize: 11, color: "var(--text-muted)" }}>
                {records.filter(r => r.status === "WATERMARKED").length} watermarked image(s)
              </span>
            </div>
            <GalleryContent records={records}
              onDelete={(id, name) => handleDelete(id)} />
          </div>
        )}

        {/* History */}
        {tab === "history" && (
          <div className="panel animate-in">
            <div className="panel-header">
              <span style={{ fontSize: 15 }}>📋</span>
              <span className="label">Image History</span>
              <button className="btn btn-ghost btn-sm" style={{ marginLeft: "auto" }}
                onClick={() => setHistKey(k => k + 1)}>
                ↺ Refresh
              </button>
            </div>
            <HistoryContent records={records}
              onDelete={(id, name) => handleDelete(id)} />
          </div>
        )}

        {/* RFID Management */}
        {tab === "rfid" && (
          <div className="panel animate-in">
            <div className="panel-header">
              <span style={{ fontSize: 15 }}>🪪</span>
              <span className="label">RFID Card Management</span>
            </div>
            <RfidContent />
          </div>
        )}

        {/* Audit Log */}
        {tab === "audit" && (
          <div className="panel animate-in">
            <div className="panel-header">
              <span style={{ fontSize: 15 }}>📜</span>
              <span className="label">Audit Log</span>
              <button className="btn btn-ghost btn-sm" style={{ marginLeft: "auto" }}
                onClick={() => fetch(`${API}/audit`).then(r => r.json())
                  .then(d => setAuditLogs(d.logs || []))}>
                ↺ Refresh
              </button>
            </div>
            <AuditContent logs={auditLogs} />
          </div>
        )}

        {/* System Status */}
        {tab === "system" && (
          <div className="panel animate-in">
            <div className="panel-header">
              <span style={{ fontSize: 15 }}>⚙</span>
              <span className="label">System Status</span>
              <button className="btn btn-ghost btn-sm" style={{ marginLeft: "auto" }}
                onClick={() => fetch(`${API}/status`).then(r => r.json())
                  .then(d => setSysStatus(d))}>
                ↺ Refresh
              </button>
            </div>
            <SystemContent status={sysStatus} />
          </div>
        )}
      </main>

      {/* ── Footer ──────────────────────────────────────────────────────────── */}
      <footer style={{
        borderTop: "1px solid var(--border-subtle)",
        padding: "14px 24px",
        display: "flex", justifyContent: "space-between",
        alignItems: "center", flexWrap: "wrap", gap: 8,
      }}>
        <span style={{ fontSize: 11, color: "var(--text-faint)", letterSpacing: "0.04em" }}>
          AuthX v3.0 — Final Year Project
        </span>
        <div style={{ display: "flex", gap: 20 }}>
          {[
            { t: "DCT/QIM Watermarking", c: "#3b82f6" },
            { t: "ESP32 USB Serial",      c: "var(--amber)" },
            { t: "SQLite · Supabase",      c: "var(--green)" },
            { t: "Tamper Detection",       c: "#a78bfa" },
          ].map(({ t, c }) => (
            <div key={t} style={{ display: "flex", alignItems: "center",
              gap: 5, fontSize: 11, color: "var(--text-faint)" }}>
              <span style={{ width: 5, height: 5, borderRadius: "50%",
                background: c, display: "inline-block" }} />
              {t}
            </div>
          ))}
        </div>
      </footer>
    </div>
  );
}
