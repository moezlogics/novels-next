"use client";

import { useMemo, useState, type DragEvent } from "react";
import { Submit } from "@/components/admin/Fields";
import { AD_PAGES, DEFAULT_AD_LAYOUT, adLayout, adsTxtLine, parseAdCode, type AdItem, type AdPage, type AdSize, type LayoutPart } from "@/lib/ads";
import { saveAds } from "@/app/newlogin/(panel)/settings-actions";

const SIZES: { key: AdSize; label: string; hint: string }[] = [
  { key: "auto", label: "Responsive", hint: "Adapts cleanly to width — best for most gaps" },
  { key: "banner", label: "Banner", hint: "Wide & horizontal — between sections" },
  { key: "box", label: "Box", hint: "Rectangle — compact content blocks" },
  { key: "multiplex", label: "Multiplex", hint: "Native grid — requires Multiplex ad unit" },
];

type Drag = { kind: "new"; size: AdSize } | { kind: "move"; id: string };

const uid = () => Math.random().toString(36).slice(2, 10);

export interface AdsManagerInitial {
  enabled: boolean;
  autoAds: boolean;
  showLabel: boolean;
  client: string;
  slot: string;
  archiveEvery: number;
  layout: string;
  txtExtra: string;
}

export default function AdsManager({ initial }: { initial: AdsManagerInitial }) {
  const [enabled, setEnabled] = useState(initial.enabled);
  const [autoAds, setAutoAds] = useState(initial.autoAds);
  const [showLabel, setShowLabel] = useState(initial.showLabel);
  const [client, setClient] = useState(initial.client);
  const [slot, setSlot] = useState(initial.slot);
  const [archiveEvery, setArchiveEvery] = useState(initial.archiveEvery);
  const [txtExtra, setTxtExtra] = useState(initial.txtExtra);
  const [layoutStr, setLayoutStr] = useState(initial.layout);
  const [items, setItems] = useState<AdItem[]>(() => adLayout({ layout: initial.layout }));
  const [hasEditedLayout, setHasEditedLayout] = useState(!!initial.layout.trim());

  const [code, setCode] = useState("");
  const [codeMsg, setCodeMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const [page, setPage] = useState<AdPage>("home");
  const [selected, setSelected] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [over, setOver] = useState<string | null>(null);

  const updateItems = (next: AdItem[], nextRaw?: string) => {
    setItems(next);
    setHasEditedLayout(nextRaw !== "");
    setLayoutStr(nextRaw ?? JSON.stringify(next));
  };

  const dirty =
    enabled !== initial.enabled ||
    autoAds !== initial.autoAds ||
    showLabel !== initial.showLabel ||
    client !== initial.client ||
    slot !== initial.slot ||
    archiveEvery !== initial.archiveEvery ||
    txtExtra !== initial.txtExtra ||
    (hasEditedLayout ? layoutStr : "") !== initial.layout;

  const pageLayout = AD_PAGES.find((p) => p.key === page)!;
  const zones = useMemo(
    () => pageLayout.main.filter((p): p is Extract<LayoutPart, { type: "zone" }> => p.type === "zone"),
    [pageLayout],
  );
  const counts = useMemo(() => Object.fromEntries(AD_PAGES.map((p) => [p.key, items.filter((a) => a.page === p.key).length])), [items]);
  const sel = items.find((a) => a.id === selected) ?? null;

  const ready = !!client && !!slot;
  const txtPreview = adsTxtLine(client);

  const fillFromCode = () => {
    const parsed = parseAdCode(code);
    if (!parsed.client && !parsed.slot) {
      setCodeMsg({ kind: "err", text: "No ca-pub-... publisher ID or data-ad-slot found in that snippet." });
      return;
    }
    if (parsed.client) setClient(parsed.client);
    if (parsed.slot) setSlot(parsed.slot);
    setCode("");
    setCodeMsg({
      kind: "ok",
      text: `Extracted ${[parsed.client && `publisher ID (${parsed.client})`, parsed.slot && `ad slot (${parsed.slot})`].filter(Boolean).join(" & ")} — click Save below to publish.`,
    });
  };

  const place = (at: string, d: Drag | null) => {
    if (!d) return;
    if (d.kind === "new") {
      const id = uid();
      updateItems([...items, { id, page, at, size: d.size }]);
      setSelected(id);
    } else {
      updateItems(items.map((a) => (a.id === d.id ? { ...a, page, at } : a)));
      setSelected(d.id);
    }
  };

  const patchItem = (id: string, p: Partial<AdItem>) => {
    updateItems(items.map((a) => (a.id === id ? { ...a, ...p } : a)));
  };

  const removeItem = (id: string) => {
    updateItems(items.filter((a) => a.id !== id));
    if (selected === id) setSelected(null);
  };

  const resetRecommended = () => {
    setSelected(null);
    updateItems(DEFAULT_AD_LAYOUT, "");
  };

  const clearAllAds = () => {
    setSelected(null);
    updateItems([], "[]");
  };

  const startDrag = (e: DragEvent, d: Drag) => {
    e.dataTransfer.effectAllowed = d.kind === "new" ? "copy" : "move";
    e.dataTransfer.setData("text/plain", JSON.stringify(d));
    setDrag(d);
  };

  const endDrag = () => {
    setDrag(null);
    setOver(null);
  };

  const renderPart = (p: LayoutPart, idx: number) => {
    if (p.type === "section") {
      return (
        <div key={`sec-${p.key}-${idx}`} className={`ad-sec${p.tall ? " tall" : ""}`}>
          <span>{p.label}</span>
          {p.hint ? <small>{p.hint}</small> : null}
        </div>
      );
    }
    const here = items.filter((a) => a.page === page && a.at === p.at);
    const active = over === p.at;
    return (
      <div
        key={`zone-${p.at}`}
        onDragOver={(e) => {
          if (!drag) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = drag.kind === "new" ? "copy" : "move";
          if (over !== p.at) setOver(p.at);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver((o) => (o === p.at ? null : o));
        }}
        onDrop={(e) => {
          e.preventDefault();
          let d = drag;
          try {
            d = JSON.parse(e.dataTransfer.getData("text/plain")) as Drag;
          } catch {
            // fallback to local drag state
          }
          place(p.at, d);
          endDrag();
        }}
        className={`ad-gap${active ? " is-over" : ""}${drag ? " is-dragging" : ""}${here.length ? " has-ads" : ""}`}
      >
        <div className="ad-gap-head">
          <span className="ad-gap-title">
            {active ? "Drop ad here" : p.label}
            {p.feed ? ` — every ${archiveEvery} novels` : ""}
          </span>
          <button
            type="button"
            className="ad-gap-add"
            onClick={() => place(p.at, { kind: "new", size: p.at === "after:writers" || p.at === "top" || p.at === "bottom" ? "banner" : "auto" })}
            aria-label={`Add ad: ${p.label}`}
          >
            <i className="fa-solid fa-plus"></i> Ad
          </button>
        </div>
        {here.length > 0 ? (
          <div className="ad-chip-list">
            {here.map((a) => (
              <div
                key={a.id}
                draggable
                onDragStart={(e) => startDrag(e, { kind: "move", id: a.id })}
                onDragEnd={endDrag}
                onClick={() => setSelected(a.id)}
                className={`ad-placed ad-placed--${a.size ?? "auto"}${selected === a.id ? " is-sel" : ""}`}
              >
                <i className="fa-solid fa-bars ad-grip" aria-hidden="true"></i>
                <i className="fa-solid fa-bullhorn" aria-hidden="true"></i>
                <span className="ad-placed-txt">
                  <b>{SIZES.find((s) => s.key === (a.size ?? "auto"))?.label}</b>
                  <small> · {a.slot ? `slot ${a.slot}` : slot ? `default (${slot})` : "default unit"}</small>
                </span>
                <button
                  type="button"
                  className="ad-placed-rm"
                  onClick={(e) => {
                    e.stopPropagation();
                    removeItem(a.id);
                  }}
                  aria-label="Remove this ad"
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <form action={saveAds}>
      <input type="hidden" name="ads_layout" value={hasEditedLayout ? layoutStr : ""} />
      <input type="hidden" name="ads_enabled" value={enabled ? "1" : ""} />
      <input type="hidden" name="ads_auto_ads" value={autoAds ? "1" : ""} />
      <input type="hidden" name="ads_show_label" value={showLabel ? "1" : ""} />

      <div className="a-grid a-g2">
        <div className="a-card">
          <h3>
            <i className="fa-solid fa-bullhorn"></i> Google AdSense Account
          </h3>
          <label className="ad-switch">
            <span>
              <b>Show ads on the site</b>
              <small>Off: removes every ad slot and stops loading AdSense scripts site-wide.</small>
            </span>
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          </label>
          <label className="ad-switch">
            <span>
              <b>Enable Auto Ads loader</b>
              <small>Loads AdSense once after page load across all public pages (for anchor/vignette/auto ads).</small>
            </span>
            <input type="checkbox" checked={autoAds} onChange={(e) => setAutoAds(e.target.checked)} />
          </label>
          <label className="ad-switch" style={{ marginBottom: 14 }}>
            <span>
              <b>Show &ldquo;Advertisement&rdquo; label</b>
              <small>Clear policy-friendly heading above each ad block.</small>
            </span>
            <input type="checkbox" checked={showLabel} onChange={(e) => setShowLabel(e.target.checked)} />
          </label>

          <div className="a-field">
            <label htmlFor="ad-paste">Paste AdSense code (auto-extract ID &amp; slot)</label>
            <textarea
              id="ad-paste"
              rows={3}
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                if (codeMsg) setCodeMsg(null);
              }}
              placeholder={'<script async src="https://pagead2.googlesyndication.com/...client=ca-pub-..."></script>\n<ins class="adsbygoogle" ... data-ad-slot="..."></ins>'}
              style={{ fontFamily: "ui-monospace,Consolas,monospace", fontSize: ".78rem" }}
            />
            <div className="a-row" style={{ marginTop: 4 }}>
              <button type="button" className="a-btn a-btn-g a-btn-sm" onClick={fillFromCode} disabled={!code.trim()}>
                <i className="fa-solid fa-code"></i> Fill in from code
              </button>
              {codeMsg ? <span className={`a-pill ${codeMsg.kind === "ok" ? "ok" : "bad"}`}>{codeMsg.text}</span> : null}
            </div>
          </div>

          <div className="a-grid a-g2">
            <div className="a-field">
              <label htmlFor="ads_client">Publisher ID</label>
              <input id="ads_client" name="ads_client" value={client} onChange={(e) => setClient(e.target.value.trim())} placeholder="ca-pub-2571706004681433" />
            </div>
            <div className="a-field">
              <label htmlFor="ads_slot">Default Ad Slot ID</label>
              <input id="ads_slot" name="ads_slot" inputMode="numeric" value={slot} onChange={(e) => setSlot(e.target.value.replace(/\D/g, ""))} placeholder="7573132907" />
            </div>
          </div>

          {txtPreview ? (
            <div className="ad-txt-box">
              <div className="a-row" style={{ justifyContent: "space-between" }}>
                <b>
                  <i className="fa-solid fa-circle-check"></i> /ads.txt active
                </b>
                <a href="/ads.txt" target="_blank" rel="noopener noreferrer" className="ad-txt-link">
                  Open /ads.txt <i className="fa-solid fa-arrow-up-right-from-square"></i>
                </a>
              </div>
              <code>{txtPreview}</code>
            </div>
          ) : null}

          <div className="a-field" style={{ marginTop: 12, marginBottom: 0 }}>
            <label htmlFor="ads_txt_extra">Extra /ads.txt lines (optional)</label>
            <textarea
              id="ads_txt_extra"
              name="ads_txt_extra"
              rows={2}
              value={txtExtra}
              onChange={(e) => setTxtExtra(e.target.value)}
              placeholder="# Optional extra sellers or partner entries"
              style={{ fontFamily: "ui-monospace,Consolas,monospace", fontSize: ".78rem" }}
            />
          </div>
        </div>

        <div className="a-card">
          <h3>
            <i className="fa-solid fa-gauge"></i> Speed, CLS &amp; Policy Safeguards
          </h3>
          <ul className="ad-tips">
            <li>
              <i className="fa-solid fa-check"></i>
              <span>
                <b>Zero LCP impact:</b> AdSense&apos;s script is loaded lazily after the page finishes loading, only when an ad comes within 600px of the screen.
              </span>
            </li>
            <li>
              <i className="fa-solid fa-check"></i>
              <span>
                <b>Zero duplicate scripts:</b> Automatically detects if <code>adsbygoogle.js</code> was already loaded and prevents double initialization.
              </span>
            </li>
            <li>
              <i className="fa-solid fa-check"></i>
              <span>
                <b>No layout shift (CLS):</b> Reserved heights hold space while loading, and unfilled slots (<code>data-ad-status=&quot;unfilled&quot;</code>) collapse away cleanly.
              </span>
            </li>
            <li>
              <i className="fa-solid fa-check"></i>
              <span>
                <b>Safe on localhost &amp; protected screens:</b> Enables <code>data-adtest=&quot;on&quot;</code> on localhost and stays off Admin, Seller, Studio, Account &amp; Checkout pages.
              </span>
            </li>
          </ul>
          <div className="ad-quick-bar">
            <span className="a-pill info">{items.length} active placements</span>
            <span className="a-sp" />
            <button type="button" className="a-btn a-btn-g a-btn-sm" onClick={resetRecommended}>
              <i className="fa-solid fa-rotate-left"></i> Reset recommended
            </button>
            <button type="button" className="a-btn a-btn-d a-btn-sm" onClick={clearAllAds}>
              Clear all
            </button>
          </div>
        </div>
      </div>

      <div className="a-card">
        <h3>
          <i className="fa-solid fa-bullhorn"></i> Visual Placement Layout Editor
        </h3>
        <p className="a-muted" style={{ marginTop: 0, fontSize: ".85rem" }}>
          Each tab shows the real sections of that page. Drag a shape from the right into any dashed gap (or tap <b>+ Ad</b>), then click an ad to set its shape or custom Ad Slot ID.
        </p>
        {!ready ? (
          <div className="a-alert err" style={{ marginBottom: 14 }}>
            <i className="fa-solid fa-triangle-exclamation"></i> Enter both Publisher ID and Default Ad Slot first — no ads will render until both are set.
          </div>
        ) : null}

        <div className="ad-page-tabs">
          {AD_PAGES.map((p) => (
            <button
              key={p.key}
              type="button"
              className={`ad-page-tab${page === p.key ? " on" : ""}`}
              onClick={() => {
                setPage(p.key);
                setSelected(null);
              }}
            >
              {p.label} <span className="ad-cnt">{counts[p.key] || 0}</span>
            </button>
          ))}
        </div>

        <div className="ad-ed-grid">
          <div className="ad-browser">
            <div className="ad-browser-bar">
              <i></i>
              <i></i>
              <i></i>
              <span>{pageLayout.label} preview</span>
            </div>
            <div className="ad-browser-body">
              <div className="ad-chrome">Site Header &amp; Navigation</div>
              {pageLayout.main.map(renderPart)}
              <div className="ad-chrome">Site Footer</div>
            </div>
          </div>

          <div className="ad-side">
            <div className="ad-box">
              <b>Add an ad</b>
              <small className="a-muted">Drag into any gap or click &ldquo;+ Ad&rdquo; inside a gap.</small>
              <div className="ad-palette">
                {SIZES.map((s) => (
                  <div key={s.key} draggable onDragStart={(e) => startDrag(e, { kind: "new", size: s.key })} onDragEnd={endDrag} className="ad-pal-item">
                    <i className="fa-solid fa-bars" aria-hidden="true"></i>
                    <div>
                      <b>{s.label}</b>
                      <small>{s.hint}</small>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {page === "archive" || page === "home" ? (
              <div className="ad-box">
                <label className="ad-feed-row" htmlFor="ads_archive_every">
                  <span>In-feed gap: 1 ad every</span>
                  <input
                    id="ads_archive_every"
                    name="ads_archive_every"
                    type="number"
                    min={3}
                    max={24}
                    value={archiveEvery}
                    onChange={(e) => setArchiveEvery(Math.min(24, Math.max(3, Number(e.target.value) || 12)))}
                    style={{ width: 76, textAlign: "center" }}
                  />
                  <span>novels</span>
                </label>
              </div>
            ) : (
              <input type="hidden" name="ads_archive_every" value={archiveEvery} />
            )}

            <div className="ad-box">
              {sel ? (
                <div className="ad-insp">
                  <div className="a-row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                    <div>
                      <b>Selected ad</b>
                      <small className="a-muted" style={{ display: "block" }}>
                        {pageLayout.label} · {zones.find((z) => z.at === sel.at)?.label || sel.at}
                      </small>
                    </div>
                    <button type="button" className="a-btn a-btn-d a-btn-xs" onClick={() => removeItem(sel.id)} aria-label="Remove selected ad">
                      <i className="fa-solid fa-trash"></i>
                    </button>
                  </div>

                  <div>
                    <small className="ad-lbl">Shape / Ad format</small>
                    <div className="ad-shape-grid">
                      {SIZES.map((s) => (
                        <button
                          key={s.key}
                          type="button"
                          onClick={() => patchItem(sel.id, { size: s.key })}
                          className={`ad-shape-btn${(sel.size ?? "auto") === s.key ? " on" : ""}`}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="a-field" style={{ marginBottom: 0 }}>
                    <label htmlFor="sel-slot" style={{ fontSize: ".76rem" }}>
                      Custom Ad Slot ID (optional)
                    </label>
                    <input
                      id="sel-slot"
                      inputMode="numeric"
                      value={sel.slot ?? ""}
                      placeholder={slot ? `Default — ${slot}` : "Numeric ad slot"}
                      onChange={(e) => {
                        const v = e.target.value.replace(/\D/g, "").slice(0, 20);
                        patchItem(sel.id, v ? { slot: v } : { slot: undefined });
                      }}
                    />
                  </div>

                  <div className="a-field" style={{ marginBottom: 0 }}>
                    <label htmlFor="sel-zone" style={{ fontSize: ".76rem" }}>
                      Move to gap
                    </label>
                    <select id="sel-zone" value={sel.at} onChange={(e) => patchItem(sel.id, { at: e.target.value })}>
                      {zones.map((z) => (
                        <option key={z.at} value={z.at}>
                          {z.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : (
                <p className="a-muted" style={{ margin: 0, fontSize: ".8rem" }}>
                  <i className="fa-solid fa-circle-info"></i> Click any placed ad on the left to change its shape, assign a specific Ad Unit Slot ID, or move it.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="a-sticky-bar">
        {dirty ? <span className="a-pill warn">Unsaved changes</span> : <span className="a-pill ok">Saved</span>}
        <Submit>
          <i className="fa-solid fa-floppy-disk"></i> Save AdSense settings
        </Submit>
      </div>
    </form>
  );
}
