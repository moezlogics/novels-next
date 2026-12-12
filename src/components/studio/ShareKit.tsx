"use client";
import { useEffect, useRef, useState } from "react";

const W = 1080;
const H = 1920;

/** Writer Studio → Share: links, WhatsApp, and a status / story picture made from the cover. */
export default function ShareKit({ url, title, writer, cover, episodes, site }: { url: string; title: string; writer: string; cover: string; episodes: number; site: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [line, setLine] = useState(episodes ? `Episode ${episodes} is out now` : "Read it now");
  const [copied, setCopied] = useState("");
  const [busy, setBusy] = useState(false);
  const epUrl = episodes ? `${url}#ep-${episodes}` : url;
  const text = `${title} by ${writer}${episodes ? ` – Episode ${episodes} is out now` : ""}. Read it on ${site}: ${epUrl}`;

  useEffect(() => {
    let live = true;
    (async () => {
      const c = canvas.current;
      const ctx = c?.getContext("2d");
      if (!c || !ctx) return;
      try {
        await document.fonts.load('80px "KN Nastaleeq"', title);
      } catch {}
      const img = cover ? await loadImg(cover).catch(() => null) : null;
      if (!live) return;
      const accent = getComputedStyle(document.documentElement).getPropertyValue("--brand").trim() || "#0f2c5c";
      // background: the cover, very blurred and darkened
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, W, H);
      if (img) {
        ctx.save();
        ctx.filter = "blur(40px) brightness(.45)";
        const s = Math.max(W / img.width, H / img.height) * 1.15;
        ctx.drawImage(img, (W - img.width * s) / 2, (H - img.height * s) / 2, img.width * s, img.height * s);
        ctx.restore();
      }
      // the cover itself
      const cw = 620;
      const ch = img ? Math.min(930, (img.height / img.width) * cw) : 930;
      const cx = (W - cw) / 2;
      const cy = 260;
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,.5)";
      ctx.shadowBlur = 60;
      ctx.shadowOffsetY = 24;
      roundRect(ctx, cx, cy, cw, ch, 28);
      ctx.fillStyle = "#222";
      ctx.fill();
      ctx.restore();
      if (img) {
        ctx.save();
        roundRect(ctx, cx, cy, cw, ch, 28);
        ctx.clip();
        ctx.drawImage(img, cx, cy, cw, ch);
        ctx.restore();
      }
      // text
      ctx.fillStyle = "#fff";
      ctx.textAlign = "center";
      ctx.direction = "inherit";
      let y = cy + ch + 130;
      ctx.font = '700 54px system-ui,-apple-system,"Segoe UI",sans-serif';
      ctx.globalAlpha = 0.85;
      ctx.fillText(line.slice(0, 40), W / 2, y);
      ctx.globalAlpha = 1;
      y += 120;
      ctx.font = '400 84px "KN Nastaleeq",system-ui,sans-serif';
      for (const l of wrap(ctx, title, W - 160).slice(0, 2)) {
        ctx.fillText(l, W / 2, y);
        y += 120;
      }
      ctx.font = '500 46px system-ui,-apple-system,"Segoe UI",sans-serif';
      ctx.globalAlpha = 0.8;
      ctx.fillText(`by ${writer}`, W / 2, y - 20);
      ctx.globalAlpha = 0.65;
      ctx.font = '600 40px system-ui,-apple-system,"Segoe UI",sans-serif';
      ctx.fillText(new URL(url).host, W / 2, H - 110);
      ctx.globalAlpha = 1;
    })();
    return () => {
      live = false;
    };
  }, [cover, line, title, writer, url]);

  const copy = (v: string, k: string) => navigator.clipboard?.writeText(v).then(() => {
    setCopied(k);
    setTimeout(() => setCopied(""), 1800);
  });

  const saveImage = async () => {
    const c = canvas.current;
    if (!c) return;
    setBusy(true);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.9));
    setBusy(false);
    if (!blob) return;
    const file = new File([blob], `${title.replace(/[^\w]+/g, "-").slice(0, 40) || "novel"}-status.jpg`, { type: "image/jpeg" });
    const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
    if (nav.canShare?.({ files: [file] })) {
      try {
        await nav.share({ files: [file], text });
        return;
      } catch {
        /* cancelled: fall back to download */
      }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };

  return (
    <>
      <div className="st-list">
        <div className="st-li">
          <span className="st-grow">
            <span className="st-t">Novel link</span>
            <span className="st-m" style={{ wordBreak: "break-all" }}>
              {url}
            </span>
          </span>
          <button className="st-btn g sm" onClick={() => copy(url, "n")}>
            {copied === "n" ? "Copied" : "Copy"}
          </button>
        </div>
        {episodes ? (
          <div className="st-li">
            <span className="st-grow">
              <span className="st-t">Latest episode ({episodes})</span>
              <span className="st-m" style={{ wordBreak: "break-all" }}>
                {epUrl}
              </span>
            </span>
            <button className="st-btn g sm" onClick={() => copy(epUrl, "e")}>
              {copied === "e" ? "Copied" : "Copy"}
            </button>
          </div>
        ) : null}
      </div>
      <div className="st-row" style={{ margin: "12px 0 22px" }}>
        <a className="st-btn wa" style={{ flex: 1 }} href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">
          <i className="fa-brands fa-whatsapp"></i> Share on WhatsApp
        </a>
        <button className="st-btn g" style={{ flex: 1 }} onClick={() => copy(text, "t")}>
          <i className="fa-regular fa-copy"></i> {copied === "t" ? "Copied" : "Copy message"}
        </button>
      </div>

      <div className="st-sec">
        <h2>Status picture</h2>
      </div>
      <div className="st-card st-share">
        <canvas ref={canvas} width={W} height={H} aria-label="Status picture preview" />
        <div className="st-field">
          <label htmlFor="line">Text above the title</label>
          <input id="line" type="text" value={line} maxLength={40} onChange={(e) => setLine(e.target.value)} />
        </div>
        <button className="st-btn p block" onClick={saveImage} disabled={busy}>
          <i className="fa-solid fa-download"></i> Save picture
        </button>
        <p style={{ margin: "10px 0 0", fontSize: ".82rem", color: "var(--ink2)", textAlign: "center" }}>For WhatsApp status, Instagram and Facebook stories.</p>
      </div>
    </>
  );
}

function loadImg(src: string) {
  return new Promise<HTMLImageElement>((ok, bad) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = bad;
    i.src = src;
  });
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number) {
  const words = text.split(/\s+/);
  const out: string[] = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(t).width > max && cur) {
      out.push(cur);
      cur = w;
    } else cur = t;
  }
  if (cur) out.push(cur);
  return out;
}
