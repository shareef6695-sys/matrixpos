"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/server/db";
import { requireHq, hqAudit } from "@/lib/server/hq";
import { hqTz } from "@/lib/hq/base";
import { formatNumber, isDocKind, nextNumberProblem, periodKey, seriesProblem, yearMonth, type NumberSeries, type ResetRule, type YearFormat } from "@/lib/hq/numbering";
import type { FormState } from "./auth";

const str = (f: FormData, k: string, max = 20) => String(f.get(k) ?? "").trim().slice(0, max);

/** Saves one kind's number range: its format, and the next number for the current period. */
export async function saveNumberSeries(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("accounts.edit");
  const kind = str(f, "kind", 30);
  if (!isDocKind(kind)) return { error: "Choose a document type" };
  const s: NumberSeries = {
    prefix: str(f, "prefix").toUpperCase(),
    separator: str(f, "separator", 1),
    yearFormat: str(f, "yearFormat") as YearFormat,
    withMonth: f.get("withMonth") === "on",
    digits: Number(str(f, "digits")),
    reset: str(f, "reset") as ResetRule,
  };
  const problem = seriesProblem(s);
  if (problem) return { error: problem };
  const wantedRaw = str(f, "next", 12).replace(/[,\s]/g, "");
  const wanted = wantedRaw ? Number(wantedRaw) : null;
  const ym = yearMonth(new Date(), hqTz());
  const period = periodKey(s, ym);
  const r = await db.$transaction(async (tx) => {
    // Lock this period's counter, so nobody takes a number while it's being moved.
    await tx.$executeRaw`INSERT INTO "HqNumberCounter" ("kind", "period", "next") VALUES (${kind}, ${period}, 1) ON CONFLICT DO NOTHING`;
    const rows = await tx.$queryRaw<{ next: number; issued: number }[]>`SELECT "next", "issued" FROM "HqNumberCounter" WHERE "kind" = ${kind} AND "period" = ${period} FOR UPDATE`;
    const current = Number(rows[0].next);
    if (wanted !== null) {
      const p = nextNumberProblem(kind, current, Number(rows[0].issued), wanted);
      if (p) return { error: p };
      if (wanted !== current) await tx.hqNumberCounter.update({ where: { kind_period: { kind, period } }, data: { next: wanted } });
    }
    await tx.hqNumberSeries.upsert({ where: { kind }, create: { kind, ...s }, update: s });
    return { current, next: wanted ?? current };
  });
  if ("error" in r) return { error: r.error };
  await hqAudit(h, "numbers.save", { kind, format: formatNumber(s, r.next, ym), from: r.current, next: r.next });
  revalidatePath("/platform/numbering");
  return { ok: `Saved. The next one will be ${formatNumber(s, r.next, ym)}.` };
}
