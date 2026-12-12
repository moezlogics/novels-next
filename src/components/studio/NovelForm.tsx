"use client";
import { useState } from "react";

type Init = { id: number; title: string; category: number; description: string; cover: string };

/** New novel (or a novel still in review): title, category, description, cover → sent for review. */
export default function NovelForm({ categories, initial }: { categories: { id: number; name: string }[]; initial?: Init }) {
  const [preview, setPreview] = useState(initial?.cover || "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <form
      className="st-card"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        fd.set("op", initial ? "update" : "create");
        if (initial) fd.set("id", String(initial.id));
        const f = fd.get("cover");
        if (f instanceof File && !f.size) fd.delete("cover");
        setBusy(true);
        setErr("");
        try {
          const r = await fetch("/api/studio/novel/", { method: "POST", body: fd });
          const j = await r.json();
          if (j.ok) return location.assign(`/studio/novels/${j.id}/?tab=${initial ? "details" : "episodes"}`);
          setErr(j.error || "Couldn't save.");
        } catch {
          setErr("No internet connection. Try again.");
        }
        setBusy(false);
      }}
    >
      <div className="st-field">
        <label htmlFor="title">Novel name</label>
        <input id="title" name="title" type="text" required minLength={2} maxLength={140} defaultValue={initial?.title} dir="auto" />
      </div>
      <div className="st-field">
        <label htmlFor="category">Category</label>
        <select id="category" name="category" required defaultValue={initial?.category || ""}>
          <option value="" disabled>
            Choose one
          </option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <div className="st-field">
        <label htmlFor="description">About the novel</label>
        <textarea id="description" name="description" rows={7} required minLength={30} maxLength={20000} defaultValue={initial?.description} dir="auto" />
        <small>What the story is about. Links are removed. After approval only Kitab Nagri can change this.</small>
      </div>
      <div className="st-field">
        <label htmlFor="cover">Cover picture</label>
        <div className="st-row" style={{ alignItems: "flex-start" }}>
          {preview ? <img className="st-cover lg" src={preview} alt="" /> : <span className="st-cover lg" />}
          <input
            id="cover"
            name="cover"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            required={!initial?.cover}
            style={{ flex: 1, minWidth: 0 }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) setPreview(URL.createObjectURL(f));
            }}
          />
        </div>
        <small>JPG, PNG or WebP, up to 8 MB. A tall cover (like a book) looks best.</small>
      </div>
      <button className="st-btn p block" disabled={busy}>
        {busy ? "Sending…" : initial ? "Save and send for review" : "Send for review"}
      </button>
      {err ? (
        <p className="st-msg err" role="alert">
          {err}
        </p>
      ) : (
        <p style={{ margin: "10px 0 0", fontSize: ".82rem", color: "var(--ink2)" }}>Kitab Nagri checks every new novel before it goes live. You can add episodes while you wait.</p>
      )}
    </form>
  );
}
