"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/server/db";
import { requireHq, hqAudit } from "@/lib/server/hq";
import { clientIp, overLimit } from "@/lib/server/ratelimit";
import { PORTAL_COOKIE, SESSION_DAYS, consumePortalLink, endPortalSession, sendPortalLink } from "@/lib/server/hq-portal";
import { portalEmail } from "@/lib/hq/portal";
import type { FormState } from "./auth";

const SENT = "If that email address belongs to one of our client contacts, a sign-in link is on its way. It works once, for 30 minutes.";

/** A contact asks for a sign-in link. The answer is the same whether or not the address is known. */
export async function requestPortalLink(_: FormState, f: FormData): Promise<FormState> {
  const email = portalEmail(String(f.get("email") ?? ""));
  if (!email) return { error: "Type the email address we have for you" };
  const ip = await clientIp();
  if (await overLimit(`portal-ip:${ip}`, 10, 15) || await overLimit(`portal-email:${email}`, 3, 15)) return { error: "Too many requests. Please wait a few minutes and try again." };
  const contacts = await db.hqContact.findMany({ where: { email: { equals: email, mode: "insensitive" }, portalEnabled: true, client: { archived: false } }, select: { id: true }, take: 5 });
  for (const c of contacts) await sendPortalLink(c.id);
  return { ok: SENT };
}

/** Signs in with a link from an email (a button press, so email scanners that open links don't use it up). */
export async function signInWithPortalLink(f: FormData) {
  const token = String(f.get("t") ?? "");
  const session = await consumePortalLink(token);
  if (!session) redirect("/portal?expired=1");
  (await cookies()).set(PORTAL_COOKIE, session, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/portal", maxAge: SESSION_DAYS * 86_400 });
  redirect("/portal/home");
}

export async function signOutPortal() {
  const jar = await cookies();
  await endPortalSession(jar.get(PORTAL_COOKIE)?.value);
  jar.set(PORTAL_COOKIE, "", { path: "/portal", maxAge: 0 });
  redirect("/portal");
}

/** From HQ: email a contact an invitation to the portal, or switch their access off (which signs them out). */
export async function portalAccess(f: FormData) {
  const h = await requireHq("clients.edit");
  const id = String(f.get("contactId") ?? "").slice(0, 40);
  const op = String(f.get("op") ?? "");
  const c = await db.hqContact.findUnique({ where: { id } });
  if (!c) return;
  const path = `/platform/clients/${c.clientId}`;
  let msg: string;
  if (op === "invite") {
    if (!c.email) redirect(`${path}?error=${encodeURIComponent("Add an email address for this contact first")}`);
    if (!c.portalEnabled) await db.hqContact.update({ where: { id }, data: { portalEnabled: true } });
    const ok = await sendPortalLink(id, { invite: true, sentById: h.userId });
    if (!ok) redirect(`${path}?error=${encodeURIComponent("The invitation couldn't be emailed. Check the email settings.")}`);
    msg = `Portal invitation sent to ${c.email}`;
  } else if (op === "off") {
    await db.$transaction([
      db.hqContact.update({ where: { id }, data: { portalEnabled: false } }),
      db.hqPortalSession.deleteMany({ where: { contactId: id } }),
      db.hqPortalLink.deleteMany({ where: { contactId: id, usedAt: null } }),
    ]);
    msg = `${c.name} can no longer use the portal`;
  } else if (op === "on") {
    await db.hqContact.update({ where: { id }, data: { portalEnabled: true } });
    msg = `${c.name} can use the portal again`;
  } else return;
  await hqAudit(h, `portal.${op}`, { contactId: id });
  revalidatePath(path);
  redirect(`${path}?ok=${encodeURIComponent(msg)}`);
}
