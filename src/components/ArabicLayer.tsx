"use client";
import { useEffect } from "react";
import { useLang } from "./I18n";
import { compile, translateText, type Dictionary } from "@/lib/i18n/dom-translate";

const ATTRS = ["placeholder", "title", "aria-label"] as const;
const SKIP = "script,style,textarea,code,pre,[data-no-tr],.font-mono,[contenteditable]";

/**
 * Shows HQ and the customer portal in Arabic when Arabic is chosen: text on the page is swapped for its translation
 * once the page has loaded, and again whenever something on it changes. Documents (quotes, invoices) are left alone:
 * they carry data-no-tr and follow their own language rules. Renders nothing.
 */
export function ArabicLayer() {
  const lang = useLang();
  useEffect(() => {
    if (lang !== "ar") return;
    let dict: Dictionary | null = null;
    let stopped = false;
    const written = new WeakMap<Node, string>();
    const original = new WeakMap<Node, string>();
    const done = new WeakMap<Element, Map<string, string>>();
    const skip = (el: Element | null) => !!el?.closest(SKIP);

    // The English a text node held before we wrote to it. React changing the node later shows up as a new value.
    const english = (n: Text) => { const v = n.nodeValue ?? ""; return written.get(n) === v ? original.get(n)! : v; };
    const write = (n: Text, ar: string) => { original.set(n, english(n)); written.set(n, ar); n.nodeValue = ar; };
    const doText = (n: Text) => {
      if (skip(n.parentElement)) return;
      // React renders `{count} lines left` as neighbouring text nodes: translate the run as one phrase when the
      // dictionary knows it, putting the Arabic in the first node and blanking the rest.
      let first: Node = n;
      while (first.previousSibling?.nodeType === Node.TEXT_NODE) first = first.previousSibling;
      const run: Text[] = [];
      for (let x: Node | null = first; x?.nodeType === Node.TEXT_NODE; x = x.nextSibling) run.push(x as Text);
      if (run.length > 1) {
        if (run.every((t) => written.get(t) === t.nodeValue)) return;
        const ar = translateText(dict!, run.map(english).join(""));
        if (ar !== null) { run.forEach((t, i) => write(t, i ? "" : ar)); return; }
      }
      for (const t of run) {
        const en = english(t), ar = translateText(dict!, en);
        if (ar !== null && ar !== en) { if (t.nodeValue !== ar) write(t, ar); }
        else if (t.nodeValue !== en) { written.delete(t); t.nodeValue = en; }
      }
    };
    const doAttrs = (el: Element) => {
      if (skip(el)) return;
      for (const a of ATTRS) {
        const v = el.getAttribute(a);
        if (!v || done.get(el)?.get(a) === v) continue;
        const ar = translateText(dict!, v);
        if (ar !== null && ar !== v) { el.setAttribute(a, ar); const m = done.get(el) ?? new Map(); m.set(a, ar); done.set(el, m); }
      }
    };
    const walk = (root: Node) => {
      if (root.nodeType === Node.TEXT_NODE) return doText(root as Text);
      if (root.nodeType !== Node.ELEMENT_NODE) return;
      const el = root as Element;
      if (skip(el)) return;
      doAttrs(el);
      const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        if (n.nodeType === Node.TEXT_NODE) doText(n as Text);
        else doAttrs(n as Element);
      }
    };
    const doTitle = () => {
      const [head, ...rest] = document.title.split(" · ");
      const ar = translateText(dict!, head)?.trim();
      // Only write when it changes: writing the title fires the observer again.
      if (ar && ar !== head) document.title = [ar, ...rest].join(" · ");
    };

    const titles = new MutationObserver(() => dict && doTitle());
    const mo = new MutationObserver((records) => {
      if (!dict) return;
      for (const r of records) {
        if (r.type === "characterData") doText(r.target as Text);
        else if (r.type === "attributes") doAttrs(r.target as Element);
        else r.addedNodes.forEach(walk);
      }
    });
    import("@/lib/i18n/hq-ar").then(({ HQ_AR }) => Promise.all([import("@/lib/i18n/ar"), import("@/lib/i18n/hq-ar-mapping")]).then(([{ AR }, { HQ_AR_MAPPING }]) => {
      if (stopped) return;
      dict = compile(HQ_AR, HQ_AR_MAPPING, AR);
      walk(document.body);
      doTitle();
      document.querySelectorAll("[data-tr-wait]").forEach((e) => e.removeAttribute("data-tr-wait"));
      mo.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS] });
      titles.observe(document.head, { subtree: true, childList: true, characterData: true });
    })).catch(() => document.querySelectorAll("[data-tr-wait]").forEach((e) => e.removeAttribute("data-tr-wait")));
    return () => { stopped = true; mo.disconnect(); titles.disconnect(); };
  }, [lang]);
  return null;
}
