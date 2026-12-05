import "server-only";
import { cache } from "react";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "./db";
import { appUrl, sendEmail } from "./email";
import { companyDetails } from "./company";

export const PORTAL_COOKIE = "mx_portal";
export const SESSION_DAYS = 30;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const raw = () => randomBytes(32).toString("base64url");

/** A new one-time sign-in link for a contact. Their older unused links stop working. */
export async function createPortalLink(contactId: string, ttlMinutes: number, sentById?: string | null) {
  const token = raw();
  await db.$transaction([
    db.hqPortalLink.deleteMany({ where: { contactId, usedAt: null } }),
    db.hqPortalLink.create({ data: { contactId, tokenHash: sha(token), expiresAt: new Date(Date.now() + ttlMinutes * 60_000), sentById: sentById ?? null } }),
  ]);
  return token;
}

/** A link that hasn't been used or expired, with its contact, without using it up. */
export async function peekPortalLink(token: string) {
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return null;
  const l = await db.hqPortalLink.findUnique({ where: { tokenHash: sha(token) }, include: { contact: { include: { client: { select: { name: true, archived: true } } } } } });
  if (!l || l.usedAt || l.expiresAt < new Date() || !l.contact.portalEnabled || l.contact.client.archived || !l.contact.email) return null;
  return l;
}

/** Uses up a sign-in link and starts a session: returns the raw session token for the cookie, or null. */
export async function consumePortalLink(token: string) {
  const l = await peekPortalLink(token);
  if (!l) return null;
  const { count } = await db.hqPortalLink.updateMany({ where: { id: l.id, usedAt: null }, data: { usedAt: new Date() } });
  if (!count) return null;
  const session = raw();
  await db.hqPortalSession.create({ data: { contactId: l.contactId, tokenHash: sha(session), expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000) } });
  await db.hqContact.update({ where: { id: l.contactId }, data: { portalLastSeenAt: new Date() } });
  return session;
}

export async function endPortalSession(token: string | undefined) {
  if (token) await db.hqPortalSession.deleteMany({ where: { tokenHash: sha(token) } });
}

/** The signed-in portal contact and their client, or null. Checked against the database on every request. */
export const portalVisitor = cache(async () => {
  const token = (await cookies()).get(PORTAL_COOKIE)?.value;
  if (!token || token.length > 80) return null;
  const s = await db.hqPortalSession.findUnique({ where: { tokenHash: sha(token) }, include: { contact: { include: { client: true } } } });
  if (!s || s.expiresAt < new Date() || !s.contact.portalEnabled || s.contact.client.archived) return null;
  // Note when they were last here, at most every ten minutes.
  if (Date.now() - s.lastSeenAt.getTime() > 600_000) {
    await db.$transaction([
      db.hqPortalSession.update({ where: { id: s.id }, data: { lastSeenAt: new Date() } }),
      db.hqContact.update({ where: { id: s.contactId }, data: { portalLastSeenAt: new Date() } }),
    ]);
  }
  return { contact: s.contact, client: s.contact.client };
});

export async function requirePortal() {
  const v = await portalVisitor();
  if (!v) redirect("/portal");
  return v;
}

/** Emails a contact a sign-in link: 30 minutes when they asked for it, 3 days when HQ invites them. */
export async function sendPortalLink(contactId: string, opts: { invite?: boolean; sentById?: string | null } = {}) {
  const c = await db.hqContact.findUnique({ where: { id: contactId }, include: { client: { select: { name: true } } } });
  if (!c?.email) return false;
  const minutes = opts.invite ? 3 * 24 * 60 : 30;
  const token = await createPortalLink(c.id, minutes, opts.sentById);
  const [base, co] = await Promise.all([appUrl(), companyDetails()]);
  const link = `${base}/portal/link?t=${token}`;
  const text = opts.invite
    ? `Hello ${c.name},\n\n${co.name} has set up an online account for ${c.client.name}. You can see your quotes, invoices, statement and warranties there, and download copies.\n\nSign in with this link (it works once, for 3 days):\n${link}\n\nAfter that, ask for a new link any time at ${base}/portal with this email address.\n\n${co.name}`
    : `Hello ${c.name},\n\nHere is your link to sign in to ${co.name}'s customer portal for ${c.client.name}. It works once, for 30 minutes:\n${link}\n\nIf you didn't ask for this, you can ignore this email.\n\n${co.name}`;
  return sendEmail({ to: c.email, subject: opts.invite ? `Your ${co.name} customer account` : `Sign in to ${co.name}`, text });
}
