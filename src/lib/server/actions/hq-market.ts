"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/server/db";
import { requireHq, hqAudit } from "@/lib/server/hq";
import { londonDayStart } from "@/lib/dates";
import { baseCurrency } from "@/lib/hq/base";
import { leadCompanyFor, MARKET_STAGES, MARKET_STATUSES, parseValueText } from "@/lib/hq/market";
import { MARKET_STARTER } from "@/lib/hq/market-starter";
import { MARKET_STARTER_CONTACTS } from "@/lib/hq/market-starter-contacts";
import type { FormState } from "./auth";

// The project tracker has its own permissions (market.*), so staff can be given the tracker alone. Making a lead
// from a project also needs leads.edit.
const str = (f: FormData, k: string, max = 500) => String(f.get(k) ?? "").trim().slice(0, max);
const opt = (f: FormData, k: string, max = 500) => str(f, k, max) || null;
const ymd = (s: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s) ? londonDayStart(s) : null);
const paths = (id?: string) => {
  revalidatePath("/platform/market");
  if (id) revalidatePath(`/platform/market/${id}`);
};

/** Only a web link is kept as a source, so nothing else can be put behind the "Source" link. */
const httpsUrl = (s: string | null) => {
  if (!s) return null;
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : undefined;
  } catch {
    return undefined;
  }
};

export async function saveMarketProject(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("market.edit");
  const id = opt(f, "id", 40);
  const name = str(f, "name", 200);
  if (!name) return { error: "Enter the project's name" };
  const stage = z.enum(MARKET_STAGES).safeParse(str(f, "stage") || "CONSTRUCTION");
  if (!stage.success) return { error: "Choose a stage" };
  const status = z.enum(MARKET_STATUSES).safeParse(str(f, "status") || "NOT_STARTED");
  if (!status.success) return { error: "Choose a status" };
  const sourceUrl = httpsUrl(opt(f, "sourceUrl", 500));
  if (sourceUrl === undefined) return { error: "The source must be a web link starting with https://" };
  const valueText = opt(f, "valueText", 120);
  const value = parseValueText(valueText, baseCurrency());
  const data = {
    name, city: opt(f, "city", 80), region: opt(f, "region", 40), sector: opt(f, "sector", 60), stage: stage.data, status: status.data,
    owner: opt(f, "owner", 200), mainContractor: opt(f, "mainContractor", 200), mepContractor: opt(f, "mepContractor", 200), consultant: opt(f, "consultant", 200),
    valueText, currency: value.currency, valueMinor: BigInt(value.minor), keyDate: opt(f, "keyDate", 120), scope: opt(f, "scope", 4000), sourceUrl,
    products: f.getAll("products").map((p) => String(p).trim().slice(0, 40)).filter(Boolean).slice(0, 20),
    assignedToId: opt(f, "assignedToId", 40), nextAction: opt(f, "nextAction", 200), nextActionAt: ymd(str(f, "nextActionAt")),
  };
  if (id) {
    if (!(await db.hqMarketProject.findUnique({ where: { id }, select: { id: true } }))) return { error: "Project not found" };
    await db.hqMarketProject.update({ where: { id }, data });
    await hqAudit(h, "market.update", { marketProjectId: id, stage: data.stage, status: data.status });
    paths(id);
    return { ok: "Saved" };
  }
  const p = await db.hqMarketProject.create({ data: { ...data, createdById: h.userId } });
  await hqAudit(h, "market.create", { marketProjectId: p.id });
  redirect(`/platform/market/${p.id}`);
}

/** Changes a project's follow-up status straight from the list. */
export async function setMarketStatus(f: FormData) {
  const h = await requireHq("market.edit");
  const id = str(f, "id", 40);
  const status = z.enum(MARKET_STATUSES).safeParse(str(f, "status"));
  if (!status.success) return;
  const before = await db.hqMarketProject.findUnique({ where: { id }, select: { status: true } });
  if (!before || before.status === status.data) return;
  await db.hqMarketProject.update({ where: { id }, data: { status: status.data } });
  await hqAudit(h, "market.status", { marketProjectId: id, status: status.data });
  paths(id);
}

/** A note, call or meeting on a project's timeline. */
export async function addMarketNote(f: FormData) {
  const h = await requireHq("market.edit");
  const id = str(f, "marketProjectId", 40);
  const body = str(f, "body", 4000);
  const kind = ["NOTE", "CALL", "EMAIL", "MEETING"].includes(str(f, "kind")) ? str(f, "kind") : "NOTE";
  if (!body || !(await db.hqMarketProject.findUnique({ where: { id }, select: { id: true } }))) return;
  await db.hqNote.create({ data: { marketProjectId: id, kind, body, userId: h.userId, userName: h.name } });
  await db.hqMarketProject.update({ where: { id }, data: { updatedAt: new Date() } });
  revalidatePath(`/platform/market/${id}`);
}

/**
 * Makes an HQ lead for the contractor on a project (the MEP contractor if known, else the main contractor) and links
 * the two, so the lead's follow-ups, quotes and win rate work as for any lead. One lead per project.
 */
export async function leadFromMarket(f: FormData) {
  const h = await requireHq("leads.edit");
  if (!h.can("market.view")) return;
  const id = str(f, "id", 40);
  const p = await db.hqMarketProject.findUnique({ where: { id }, include: { contacts: true } });
  if (!p) return;
  if (p.leadId) redirect(`/platform/leads/${p.leadId}`);
  // "contact:<id>" picks one of the project's contacts (its phone and email go on the lead); "company:<name>" a name.
  const pick = str(f, "pick", 200);
  const contact = pick.startsWith("contact:") ? p.contacts.find((c) => c.id === pick.slice(8)) : undefined;
  const company = (contact?.company ?? (pick.startsWith("company:") ? pick.slice(8).trim() : "") ?? "").slice(0, 160) || leadCompanyFor(p);
  const assignee = p.assignedToId && (await db.hqMember.findUnique({ where: { userId: p.assignedToId }, select: { role: true } }));
  const lead = await db.$transaction(async (tx) => {
    const l = await tx.hqLead.create({
      data: {
        title: `Supply for ${p.name}`.slice(0, 200), company, source: "Project tracker", stage: "NEW", currency: baseCurrency(), valueMinor: 0,
        email: contact?.email ?? null, phone: contact?.phone ?? null,
        // The person looking after the project keeps the lead, unless their role can't open Leads.
        ownerId: p.assignedToId && !(assignee && !["MANAGER", "SALES"].includes(assignee.role)) ? p.assignedToId : h.userId,
        notes: [
          `Project: ${p.name}${p.city ? `, ${p.city}` : ""}`,
          p.owner ? `Owner: ${p.owner}` : null, p.mainContractor ? `Main contractor: ${p.mainContractor}` : null,
          p.mepContractor ? `MEP contractor: ${p.mepContractor}` : null, p.consultant ? `Consultant: ${p.consultant}` : null,
          p.valueText ? `Project value: ${p.valueText}` : null, p.products.length ? `Products: ${p.products.join(", ")}` : null,
          p.sourceUrl ? `Source: ${p.sourceUrl}` : null,
          contact?.website ? `Website: ${contact.website}` : null, contact?.vendorUrl ? `Supplier registration: ${contact.vendorUrl}` : null,
        ].filter(Boolean).join("\n").slice(0, 4000),
      },
    });
    if (p.nextAction && p.nextActionAt) {
      await tx.hqFollowUp.create({ data: { leadId: l.id, kind: "CALL", subject: p.nextAction, dueAt: p.nextActionAt, assignedToId: l.ownerId, createdById: h.userId } });
    }
    await tx.hqMarketProject.update({ where: { id }, data: { leadId: l.id, ...(p.status === "NOT_STARTED" || p.status === "RESEARCHING" ? { status: "CONTACTED" } : {}) } });
    await tx.hqNote.create({ data: { marketProjectId: id, kind: "NOTE", body: `Lead made for ${company ?? "this project"}.`, userId: h.userId, userName: h.name } });
    return l;
  });
  await hqAudit(h, "market.lead", { marketProjectId: id, leadId: lead.id });
  paths(id);
  revalidatePath("/platform/leads");
  redirect(`/platform/leads/${lead.id}`);
}

/** Removes a project and its notes. A lead made from it stays. Owners and managers only. */
export async function deleteMarketProject(f: FormData) {
  const h = await requireHq("market.edit");
  if (h.role !== "OWNER" && h.role !== "MANAGER") return;
  const id = str(f, "id", 40);
  const p = await db.hqMarketProject.findUnique({ where: { id }, select: { id: true, name: true } });
  if (!p) return;
  await db.hqMarketProject.delete({ where: { id } });
  await hqAudit(h, "market.delete", { marketProjectId: id, name: p.name });
  revalidatePath("/platform/market");
  redirect("/platform/market");
}

/**
 * Loads the researched list of Saudi projects (see market-starter.ts), skipping any already loaded, so pressing it
 * twice adds nothing. Owners and managers only. Nothing goes into Leads or Clients.
 */
export async function loadMarketStarter() {
  const h = await requireHq("market.edit");
  if (h.role !== "OWNER" && h.role !== "MANAGER") return;
  const have = new Set((await db.hqMarketProject.findMany({ where: { ref: { not: null } }, select: { ref: true } })).map((p) => p.ref));
  const added = await loadStarterProjects(h.userId, have);
  const contacts = await loadStarterContacts();
  await hqAudit(h, "market.starter", { added, contacts });
  revalidatePath("/platform/market");
}

/** Adds the researched public contacts to starter projects that have none yet (so it never doubles them up). */
async function loadStarterContacts() {
  const projects = await db.hqMarketProject.findMany({ where: { ref: { in: Object.keys(MARKET_STARTER_CONTACTS) }, contacts: { none: {} } }, select: { id: true, ref: true } });
  const data = projects.flatMap((p) => (MARKET_STARTER_CONTACTS[p.ref!] ?? []).map((c) => contactData(p.id, c)).filter((c): c is NonNullable<typeof c> => !!c));
  if (data.length) await db.hqMarketContact.createMany({ data });
  return data.length;
}

async function loadStarterProjects(userId: string, have: Set<string | null>) {
  const add = MARKET_STARTER.filter((p) => !have.has(p.ref));
  if (add.length) {
    await db.hqMarketProject.createMany({
      data: add.map(({ ref, name, city, region, sector, stage, owner, mainContractor, mepContractor, consultant, valueText, keyDate, scope, sourceUrl, products }) => {
        const v = parseValueText(valueText, "SAR");
        const blank = (s: string) => s.trim() || null;
        return {
          ref, name, city: blank(city), region: blank(region), sector: blank(sector), stage, owner: blank(owner), mainContractor: blank(mainContractor),
          mepContractor: blank(mepContractor), consultant: blank(consultant), valueText: blank(valueText), currency: v.currency, valueMinor: BigInt(v.minor),
          keyDate: blank(keyDate), scope: blank(scope), sourceUrl: httpsUrl(blank(sourceUrl)) ?? null, products, createdById: userId,
        };
      }),
      skipDuplicates: true,
    });
  }
  return add.length;
}

// ---------------- Contacts ----------------

const CONTACT_ROLES = ["MEP", "MAIN", "OWNER", "CONSULTANT", "OTHER"];

/** A contact checked and trimmed, or null if it has nothing to reach the company by. Links must be web links. */
function contactData(projectId: string, c: { company: string; role?: string; phone?: string; email?: string; website?: string; vendorUrl?: string; sourceUrl?: string }) {
  const company = (c.company ?? "").trim().slice(0, 160);
  const t = (s?: string, max = 200) => (s ?? "").trim().slice(0, max) || null;
  const email = t(c.email)?.toLowerCase() ?? null;
  const link = (s?: string) => httpsUrl(t(s, 500)) ?? null;
  const row = {
    projectId, company, role: CONTACT_ROLES.includes(c.role ?? "") ? c.role! : "OTHER", phone: t(c.phone, 60),
    email: email && /^\S+@\S+\.\S+$/.test(email) ? email : null, website: link(c.website), vendorUrl: link(c.vendorUrl), sourceUrl: link(c.sourceUrl),
  };
  return company && (row.phone || row.email || row.website) ? row : null;
}

export async function addMarketContact(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("market.edit");
  const projectId = str(f, "projectId", 40);
  if (!(await db.hqMarketProject.findUnique({ where: { id: projectId }, select: { id: true } }))) return { error: "Project not found" };
  const company = str(f, "company", 160);
  if (!company) return { error: "Enter the company's name" };
  for (const k of ["website", "vendorUrl", "sourceUrl"]) if (httpsUrl(opt(f, k, 500)) === undefined) return { error: "Links must be web links starting with https://" };
  const email = opt(f, "email", 200);
  if (email && !/^\S+@\S+\.\S+$/.test(email)) return { error: "Enter a valid email" };
  const row = contactData(projectId, { company, role: str(f, "role", 20), phone: str(f, "phone", 60), email: email ?? "", website: str(f, "website", 500), vendorUrl: str(f, "vendorUrl", 500), sourceUrl: str(f, "sourceUrl", 500) });
  if (!row) return { error: "Add a phone, email or website" };
  await db.hqMarketContact.create({ data: row });
  await hqAudit(h, "market.contact", { marketProjectId: projectId, company });
  paths(projectId);
  return { ok: "Contact added" };
}

export async function deleteMarketContact(f: FormData) {
  const h = await requireHq("market.edit");
  const id = str(f, "id", 40);
  const c = await db.hqMarketContact.findUnique({ where: { id }, select: { projectId: true, company: true } });
  if (!c) return;
  await db.hqMarketContact.delete({ where: { id } });
  await hqAudit(h, "market.contact.delete", { marketProjectId: c.projectId, company: c.company });
  paths(c.projectId);
}
