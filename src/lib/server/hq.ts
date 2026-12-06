import "server-only";
import { randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { notFound, redirect } from "next/navigation";
import { db } from "./db";
import { signedInUser } from "./auth";
import { isPlatformAdmin } from "./billing";
import { audit } from "./till";
import { can, type HqPermission, type HqRoleName } from "@/lib/hq/roles";
import { isCurrency } from "@/lib/hq/money";
import { baseCurrency } from "@/lib/hq/base";
import { nextDocNumber } from "./hq-numbers";

export interface HqSession { userId: string; orgId: string; name: string; role: HqRoleName; can: (p: HqPermission) => boolean }

/**
 * The signed-in HQ user, or null. The platform owner (a confirmed PLATFORM_ADMIN_EMAILS owner) is OWNER;
 * HQ staff need an active account, a confirmed email (set when they choose a password from their invite)
 * and an HqMember row. Read from the database on every request, so removing someone takes effect at once.
 */
/** Roles that see money and personal data: they must use two-step sign-in when the owner requires it. */
export const TWO_STEP_ROLES: readonly HqRoleName[] = ["OWNER", "MANAGER", "ACCOUNTS"];

/** The signed-in HQ user, and whether they still have to turn on two-step sign-in before using HQ. */
async function hqSessionState(): Promise<{ h: HqSession; needs2fa: boolean } | null> {
  const u = await signedInUser();
  if (!u) return null;
  let role: HqRoleName | null = null;
  if (u.hqRole) role = u.emailVerified ? u.hqRole : null;
  else if (await isPlatformAdmin()) role = "OWNER";
  if (!role) return null;
  const r = role;
  const h: HqSession = { userId: u.session.userId, orgId: u.session.orgId, name: u.session.name, role: r, can: (p) => can(r, p) };
  let needs2fa = false;
  if (TWO_STEP_ROLES.includes(r)) {
    const [me, settings] = await Promise.all([
      db.user.findUnique({ where: { id: h.userId }, select: { totpEnabledAt: true, email: true } }),
      db.hqSettings.findUnique({ where: { id: "hq" }, select: { require2fa: true } }),
    ]);
    // The demo accounts can't turn it on, so they are let through.
    needs2fa = (settings?.require2fa ?? true) && !me?.totpEnabledAt && !me?.email?.endsWith("@demo.matrixpos.uk");
  }
  return { h, needs2fa };
}

/**
 * The signed-in HQ user, or null. The platform owner (a confirmed PLATFORM_ADMIN_EMAILS owner) is OWNER;
 * HQ staff need an active account, a confirmed email (set when they choose a password from their invite)
 * and an HqMember row. Read from the database on every request, so removing someone takes effect at once.
 * Someone who must turn on two-step sign-in first gets null here (so APIs refuse them) until they have.
 */
export async function hqSession(): Promise<HqSession | null> {
  const s = await hqSessionState();
  return s && !s.needs2fa ? s.h : null;
}

/**
 * For every HQ page and server action. Anyone who isn't HQ gets a 404, so HQ can't be discovered;
 * HQ staff without the permission are sent back to the HQ home page. Owners, managers and accounts staff without
 * two-step sign-in (when required) are sent to My account to turn it on; `setup` is for that page and the layout.
 */
export async function requireHq(perm?: HqPermission, opts: { setup?: boolean } = {}): Promise<HqSession> {
  const u = await signedInUser();
  if (!u) redirect("/login?next=/platform/home");
  const s = await hqSessionState();
  if (!s) notFound();
  if (s.needs2fa && !opts.setup) redirect("/platform/account?setup=1");
  const h = s.h;
  if (perm && !h.can(perm)) redirect("/platform/home?denied=1");
  return h;
}

export const hqAudit = (h: HqSession, action: string, detail?: Record<string, string | number | boolean | null>) =>
  audit(h.orgId, h.userId, `hq.${action}`, detail ?? undefined);

/** QT-2026-00001, or as set under Setup → Number ranges. */
export const nextQuoteNumber = (at = new Date()) => nextDocNumber("QUOTE", at);

/** The secret in a client's view link. 32 random bytes, so it can't be guessed. */
export const publicToken = () => randomBytes(32).toString("base64url");

/** The latest rate on or before the date: how many units of the currency one unit of the base currency buys. */
export async function rateFor(currency: string, at = new Date()): Promise<number | null> {
  if (currency === baseCurrency()) return 1;
  const r = await db.hqFxRate.findFirst({ where: { currency, date: { lte: at } }, orderBy: { date: "desc" } })
    ?? await db.hqFxRate.findFirst({ where: { currency }, orderBy: { date: "asc" } });
  return r ? Number(r.perGbp) : null;
}

/** Latest rate per currency, for pages that convert many amounts to the base currency. */
export async function latestRates(): Promise<Record<string, number>> {
  const rows = await db.hqFxRate.findMany({ orderBy: { date: "desc" } });
  const out: Record<string, number> = { [baseCurrency()]: 1 };
  for (const r of rows) if (!(r.currency in out)) out[r.currency] = Number(r.perGbp);
  return out;
}

/** Picks the rate for a document: the one typed on the form if valid, otherwise the stored rate. */
export async function documentRate(currency: string, typed: string, at: Date): Promise<number | string> {
  if (!isCurrency(currency)) return "Choose a currency";
  if (currency === baseCurrency()) return 1;
  const t = Number(String(typed).replace(/,/g, ""));
  if (typed && Number.isFinite(t) && t > 0 && t < 1e9) return t;
  const stored = await rateFor(currency, at);
  return stored ?? `Add an exchange rate for ${currency} under Currencies first, or type one on the form`;
}

/** Pass the transaction that creates the credit note, so its number is only used if it is. */
export const nextCreditNumber = (at: Date, tx: Prisma.TransactionClient) => nextDocNumber("CREDIT_NOTE", at, tx);
