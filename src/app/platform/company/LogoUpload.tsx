"use client";
import { useRef, useState, useTransition } from "react";
import { LOGO_MAX_BYTES, LOGO_MAX_PX } from "@/lib/hq/logo";
import type { FormState } from "@/lib/server/actions/auth";

type Action = (s: FormState, f: FormData) => Promise<FormState>;

/** Turns any image the browser can show (PNG, JPEG, WebP, SVG...) into a PNG no wider or taller than LOGO_MAX_PX. */
async function toLogo(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    // An SVG without a size reports 0 × 0: draw it at the largest size allowed.
    const w0 = img.naturalWidth || LOGO_MAX_PX, h0 = img.naturalHeight || LOGO_MAX_PX / 2;
    const k = Math.min(1, LOGO_MAX_PX / w0, LOGO_MAX_PX / h0);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w0 * k));
    canvas.height = Math.max(1, Math.round(h0 * k));
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const limit = Math.floor(LOGO_MAX_BYTES / 3) * 4;
    let out = canvas.toDataURL("image/png");
    if (out.length > limit) {
      // A photo: a JPEG on white is far smaller (JPEG has no transparency).
      ctx.globalCompositeOperation = "destination-over";
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      out = canvas.toDataURL("image/jpeg", 0.85);
    }
    if (out.length > limit) throw new Error("too big");
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Pick, preview and save the company logo; or remove it. */
export function LogoUpload({ current, save, remove, edit }: { current: string | null; save: Action; remove: () => Promise<FormState>; edit: boolean }) {
  const [data, setData] = useState("");
  const [msg, setMsg] = useState<FormState>(undefined);
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const shown = data || current;
  // After a save or remove the page reloads its data, so `current` is the saved logo (or null).
  const done = (r: FormState) => {
    setMsg(r);
    if (r?.ok) { setData(""); if (input.current) input.current.value = ""; }
  };

  const pick = async (f: File | undefined) => {
    setMsg(undefined);
    setData("");
    if (!f) return;
    if (!f.type.startsWith("image/")) { setMsg({ error: "Choose an image file: PNG, JPEG, WebP or SVG." }); return; }
    try { setData(await toLogo(f)); } catch { setMsg({ error: "That image couldn't be used. Try a smaller PNG or JPEG." }); }
  };
  const upload = () => start(async () => { const f = new FormData(); f.set("logo", data); done(await save(undefined, f)); });

  return (
    <div className="space-y-3">
      <div className="flex h-28 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-[repeating-conic-gradient(#f1f5f9_0_25%,#fff_0_50%)] bg-[length:16px_16px] p-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- a data: or same-origin image, sized by CSS */}
        {shown ? <img src={shown} alt="Company logo" className="max-h-full max-w-full object-contain" /> : <span className="text-sm text-slate-500">No logo yet</span>}
      </div>
      {edit && (
        <div className="space-y-3">
          <input ref={input} type="file" aria-label="Choose a logo image" accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif"
            className="block w-full text-sm file:me-3 file:rounded-lg file:border-0 file:bg-violet-50 file:px-3 file:py-2 file:font-semibold file:text-violet-800 hover:file:bg-violet-100"
            onChange={(e) => pick(e.target.files?.[0])} />
          <p className="text-xs text-slate-500">A PNG with a transparent background works best, about 600 × 200 pixels. Larger images are scaled down; WebP and SVG are turned into PNG.</p>
          {msg?.error && <p className="text-sm text-red-600">{msg.error}</p>}
          {msg?.ok && <p className="text-sm text-emerald-700">{msg.ok}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-primary" disabled={!data || pending} onClick={upload}>{pending && data ? "Saving…" : "Save logo"}</button>
            {current && !data && (
              <button type="button" className="btn-secondary" disabled={pending} onClick={() => start(async () => done(await remove()))}>Remove logo</button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
