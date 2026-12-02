import { createElement, type ReactNode } from "react";

const ATTR_TO_REACT: Record<string, string> = {
  class: "className",
  for: "htmlFor",
  crossorigin: "crossOrigin",
  referrerpolicy: "referrerPolicy",
  fetchpriority: "fetchPriority",
  httpequiv: "httpEquiv",
  "http-equiv": "httpEquiv",
  charset: "charSet",
  nomodule: "noModule",
  tabindex: "tabIndex",
  srcset: "srcSet",
  imagesrcset: "imageSrcSet",
  imagesizes: "imageSizes",
  hreflang: "hrefLang",
  itemprop: "itemProp",
  itemscope: "itemScope",
  itemtype: "itemType",
  itemref: "itemRef",
  itemid: "itemID",
};

const BOOL_ATTRS = new Set(["async", "defer", "nomodule", "disabled", "hidden", "itemscope"]);
const SKIP_ATTRS = new Set(["key", "ref", "children", "dangerouslysetinnerhtml", "style"]);
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, code: string) => {
    const lc = code.toLowerCase();
    if (ENTITIES[lc]) return ENTITIES[lc];
    if (lc.startsWith("#x")) {
      const cp = parseInt(lc.slice(2), 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : m;
    }
    if (lc.startsWith("#")) {
      const cp = parseInt(lc.slice(1), 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : m;
    }
    return m;
  });
}

function parseAttrs(raw: string): { props: Record<string, string | boolean>; lower: Record<string, string> } {
  const props: Record<string, string | boolean> = {};
  const lower: Record<string, string> = {};
  const attrRe = /([a-zA-Z_:][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m: RegExpExecArray | null;
  while ((m = attrRe.exec(raw))) {
    const name = m[1].toLowerCase();
    if (SKIP_ATTRS.has(name) || /^on[a-z]/.test(name)) continue;
    const rawVal = m[2] ?? m[3] ?? m[4];
    const reactName = ATTR_TO_REACT[name] || name;
    if (BOOL_ATTRS.has(name)) {
      if (rawVal === undefined || rawVal === "" || rawVal.toLowerCase() === name || rawVal.toLowerCase() === "true") {
        props[reactName] = true;
        lower[name] = "";
      }
      continue;
    }
    const val = rawVal === undefined ? "" : decodeEntities(rawVal);
    props[reactName] = val;
    lower[name] = val;
  }
  return { props, lower };
}

/**
 * Parse raw HTML meant for <head> (<meta>, <link>, <script>, <style>, <noscript>, <base>)
 * into React nodes rendered directly inside <head> on SSR. Comments and stray text are skipped
 * so malformed snippets never terminate <head> prematurely.
 */
export function parseHeadSnippets(snippets: (string | undefined | null)[], keyPrefix = "head"): { nodes: ReactNode[]; metaNames: Set<string> } {
  const nodes: ReactNode[] = [];
  const metaNames = new Set<string>();
  const tagRe = /<!--[\s\S]*?-->|<(script|style|noscript)\b((?:[^>"']|"[^"]*"|'[^']*')*?)>([\s\S]*?)<\/\1\s*>|<(meta|link|base)\b((?:[^>"']|"[^"]*"|'[^']*')*?)\s*\/?>|<script\b((?:[^>"']|"[^"]*"|'[^']*')*?)\s*\/>/gi;

  let idx = 0;
  for (const html of snippets) {
    if (!html || !html.trim()) continue;
    tagRe.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = tagRe.exec(html))) {
      const pairedTag = m[1]?.toLowerCase();
      const voidTag = m[4]?.toLowerCase();
      const selfClosingScript = m[6] !== undefined;
      const tag = pairedTag || voidTag || (selfClosingScript ? "script" : "");
      if (!tag) continue;

      const attrStr = m[2] ?? m[5] ?? m[6] ?? "";
      const body = pairedTag ? m[3] || "" : "";
      const { props, lower } = parseAttrs(attrStr);

      if (tag === "meta" && lower.name) metaNames.add(lower.name.toLowerCase());

      const key = `${keyPrefix}-${idx++}`;
      if (tag === "meta" || tag === "link" || tag === "base") {
        nodes.push(createElement(tag, { key, ...props }));
      } else if (tag === "style") {
        nodes.push(createElement("style", { key, ...props, dangerouslySetInnerHTML: { __html: body.replace(/<\/style/gi, "") } }));
      } else if (tag === "noscript") {
        nodes.push(createElement("noscript", { key, ...props, dangerouslySetInnerHTML: { __html: body } }));
      } else if (tag === "script") {
        if (lower.src && !body.trim()) {
          nodes.push(createElement("script", { key, ...props }));
        } else {
          nodes.push(createElement("script", { key, ...props, dangerouslySetInnerHTML: { __html: body } }));
        }
      }
    }
  }
  return { nodes, metaNames };
}
