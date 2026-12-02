"use client";
import { useEffect } from "react";

function cloneScript(old: HTMLScriptElement): HTMLScriptElement {
  const s = document.createElement("script");
  for (const { name, value } of Array.from(old.attributes)) s.setAttribute(name, value);
  if (!old.hasAttribute("defer")) s.async = true;
  if (old.textContent) s.text = old.textContent;
  return s;
}

/** Google Analytics / LaraPush / footer snippets — injected after first interaction (never on the LCP path). */
export default function ThirdParty({ snippets }: { snippets: string[] }) {
  useEffect(() => {
    const w = window as Window & { __knThirdParty?: boolean };
    let done = false;
    const inject = () => {
      if (done || w.__knThirdParty) return;
      done = true;
      w.__knThirdParty = true;
      snippets.forEach((html) => {
        const wrap = document.createElement("div");
        wrap.innerHTML = html;
        Array.from(wrap.childNodes).forEach((node) => {
          if (node.nodeName === "SCRIPT") {
            document.body.appendChild(cloneScript(node as HTMLScriptElement));
          } else if (node.nodeType === 1) {
            const el = node as Element;
            el.querySelectorAll("script").forEach((sc) => sc.replaceWith(cloneScript(sc)));
            document.body.appendChild(el);
          }
        });
      });
    };
    const evs = ["pointerdown", "keydown", "scroll", "touchstart"];
    const onAny = () => setTimeout(inject, 500);
    evs.forEach((e) => window.addEventListener(e, onAny, { passive: true, once: true }));
    const t = setTimeout(inject, 12000);
    return () => {
      clearTimeout(t);
      evs.forEach((e) => window.removeEventListener(e, onAny));
    };
  }, [snippets]);
  return null;
}
