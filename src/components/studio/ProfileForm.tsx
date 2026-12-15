"use client";
import { useState } from "react";
import { WRITER_SOCIALS } from "@/lib/socials";
import type { WriterSocials } from "@/lib/types";

/** Square-crops the picked photo in the browser (it shows round everywhere) and makes it light. */
async function squarePhoto(f: File): Promise<Blob> {
  const bmp = await createImageBitmap(f);
  const side = Math.min(bmp.width, bmp.height);
  const size = Math.min(800, side);
  const c = document.createElement("canvas");
  c.width = c.height = size;
  c.getContext("2d")!.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, size, size);
  return new Promise((ok, bad) => c.toBlob((b) => (b ? ok(b) : bad(new Error("photo"))), "image/jpeg", 0.9));
}

export default function ProfileForm({ name, photo, bio, shortBio, socials }: { name: string; photo: string; bio: string; shortBio: string; socials: WriterSocials }) {
  const [pic, setPic] = useState(photo);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        fd.delete("photo_pick");
        if (blob) fd.set("photo", new File([blob], "photo.jpg", { type: "image/jpeg" }));
        fd.set("socials", "1");
        setBusy(true);
        setMsg(null);
        try {
          const j = await (await fetch("/api/studio/profile/", { method: "POST", body: fd })).json();
          if (j.ok) {
            setBlob(null);
            setMsg({ ok: true, t: j.changed ? "Saved. Your writer page is updated." : "Nothing changed." });
          } else setMsg({ ok: false, t: j.error || "Couldn't save." });
        } catch {
          setMsg({ ok: false, t: "No internet connection. Try again." });
        }
        setBusy(false);
      }}
    >
      <div className="st-card">
        <div className="st-photo">
          {pic ? <img className="st-ava" src={pic} alt="" /> : <span className="st-ava">{name[0]}</span>}
          <div>
            <b style={{ display: "block" }}>{name}</b>
            <label className="st-btn g sm" style={{ marginTop: 8 }}>
              <i className="fa-solid fa-camera"></i> Change photo
              <input
                type="file"
                name="photo_pick"
                accept="image/jpeg,image/png,image/webp"
                hidden
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  try {
                    const b = await squarePhoto(f);
                    setBlob(b);
                    setPic(URL.createObjectURL(b));
                  } catch {
                    setMsg({ ok: false, t: "That photo couldn't be opened. Try another one." });
                  }
                }}
              />
            </label>
          </div>
        </div>
        {blob ? <p style={{ margin: "10px 0 0", fontSize: ".82rem", color: "var(--ink2)" }}>Tap Save to use this photo everywhere.</p> : null}
      </div>

      <div className="st-card">
        <div className="st-field">
          <label htmlFor="short_bio">Short bio</label>
          <textarea id="short_bio" name="short_bio" rows={3} maxLength={600} defaultValue={shortBio} dir="auto" style={{ minHeight: 90 }} />
          <small>One or two lines. Shown on your novel pages.</small>
        </div>
        <div className="st-field" style={{ marginBottom: 0 }}>
          <label htmlFor="bio">About you</label>
          <textarea id="bio" name="bio" rows={8} maxLength={8000} defaultValue={bio} dir="auto" />
          <small>Shown on your writer page. Leave an empty line between paragraphs. Links are removed.</small>
        </div>
      </div>

      <div className="st-card">
        <b style={{ display: "block", marginBottom: 4 }}>Social accounts</b>
        <p style={{ margin: "0 0 12px", fontSize: ".82rem", color: "var(--ink2)" }}>Shown as icons on your writer page. Each box takes a link from that app only. Leave empty to hide.</p>
        {WRITER_SOCIALS.map((s) => (
          <div className="st-field" key={s.k}>
            <label htmlFor={`social_${s.k}`}>
              <i className={s.icon} style={{ width: 18 }}></i> {s.label}
            </label>
            <input id={`social_${s.k}`} name={`social_${s.k}`} type="text" inputMode="url" defaultValue={socials[s.k] || ""} placeholder={s.ph} maxLength={300} autoCapitalize="off" autoCorrect="off" />
          </div>
        ))}
      </div>

      <div style={{ position: "sticky", bottom: "calc(var(--tab-h) + var(--safe-b) + 10px)", marginTop: 12 }}>
        <button className="st-btn p block" disabled={busy} style={{ boxShadow: "0 8px 24px rgba(0,0,0,.15)" }}>
          {busy ? "Saving…" : "Save profile"}
        </button>
      </div>
      {msg ? (
        <p className={`st-msg ${msg.ok ? "ok" : "err"}`} role="status">
          {msg.t}
        </p>
      ) : null}
    </form>
  );
}
