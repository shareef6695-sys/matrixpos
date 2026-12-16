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
import type { FormState } from "./auth";

// The project tracker uses the Leads permissions: whoever works leads finds and follows up projects.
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
  const h = await requireHq("leads.edit");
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
  const h = await requireHq("leads.edit");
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
  const h = await requireHq("leads.edit");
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
  const id = str(f, "id", 40);
  const p = await db.hqMarketProject.findUnique({ where: { id } });
  if (!p) return;
  if (p.leadId) redirect(`/platform/leads/${p.leadId}`);
  const company = opt(f, "company", 160) ?? leadCompanyFor(p);
  const lead = await db.$transaction(async (tx) => {
    const l = await tx.hqLead.create({
      data: {
        title: `Supply for ${p.name}`.slice(0, 200), company, source: "Project tracker", stage: "NEW", currency: baseCurrency(), valueMinor: 0,
        ownerId: p.assignedToId ?? h.userId,
        notes: [
          `Project: ${p.name}${p.city ? `, ${p.city}` : ""}`,
          p.owner ? `Owner: ${p.owner}` : null, p.mainContractor ? `Main contractor: ${p.mainContractor}` : null,
          p.mepContractor ? `MEP contractor: ${p.mepContractor}` : null, p.consultant ? `Consultant: ${p.consultant}` : null,
          p.valueText ? `Project value: ${p.valueText}` : null, p.products.length ? `Products: ${p.products.join(", ")}` : null,
          p.sourceUrl ? `Source: ${p.sourceUrl}` : null,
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
  const h = await requireHq("leads.edit");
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
  const h = await requireHq("leads.edit");
  if (h.role !== "OWNER" && h.role !== "MANAGER") return;
  const have = new Set((await db.hqMarketProject.findMany({ where: { ref: { not: null } }, select: { ref: true } })).map((p) => p.ref));
  const add = MARKET_STARTER.filter((p) => !have.has(p.ref));
  if (add.length) {
    await db.hqMarketProject.createMany({
      data: add.map(({ ref, name, city, region, sector, stage, owner, mainContractor, mepContractor, consultant, valueText, keyDate, scope, sourceUrl, products }) => {
        const v = parseValueText(valueText, "SAR");
        const blank = (s: string) => s.trim() || null;
        return {
          ref, name, city: blank(city), region: blank(region), sector: blank(sector), stage, owner: blank(owner), mainContractor: blank(mainContractor),
          mepContractor: blank(mepContractor), consultant: blank(consultant), valueText: blank(valueText), currency: v.currency, valueMinor: BigInt(v.minor),
          keyDate: blank(keyDate), scope: blank(scope), sourceUrl: httpsUrl(blank(sourceUrl)) ?? null, products, createdById: h.userId,
        };
      }),
      skipDuplicates: true,
    });
  }
  await hqAudit(h, "market.starter", { added: add.length });
  revalidatePath("/platform/market");
}
