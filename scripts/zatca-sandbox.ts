/**
 * Runs the whole ZATCA Phase 2 flow against ZATCA's own servers and prints what ZATCA says about each document:
 * key and CSR, compliance CSID (OTP), the compliance checks on a wide set of documents (shop tills and Horizon HQ,
 * standard and simplified, invoices, credit and debit notes, zero-rated, exempt and out of scope lines, foreign
 * currency, weighed goods), then the production CSID, clearance and reporting where the environment allows.
 *
 * Nothing touches the database. Run it from a machine that can reach gw-fatoora.zatca.gov.sa:
 *
 *   npx tsx scripts/zatca-sandbox.ts                      # developer portal sandbox, OTP 123345
 *   npx tsx scripts/zatca-sandbox.ts --env SIMULATION --otp 123456 --vat 3XXXXXXXXXXXXX3 --crn 1010XXXXXX
 *
 * The simulation needs a real OTP from fatoora.zatca.gov.sa (Simulation portal) and the business's own VAT and CR
 * numbers. Exits 1 if ZATCA rejects anything.
 */
import { randomUUID } from "node:crypto";
import { buildCsr, generateKeys, type ZatcaEnv } from "../src/lib/zatca/csr";
import { tokenCertificate, zatcaApi, type ZatcaResult } from "../src/lib/zatca/api";
import { FIRST_PIH, type ZatcaInvoiceInput } from "../src/lib/zatca/invoice";
import { signInvoice, type Csid } from "../src/lib/zatca/sign";
import { hqZatcaInput, type HqZatcaClient } from "../src/lib/hq/zatca-doc";

const arg = (name: string, fallback: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const env = arg("env", "SANDBOX").toUpperCase() as ZatcaEnv;
const otp = arg("otp", "123345");
const seller: ZatcaInvoiceInput["seller"] = {
  name: arg("name", "مؤسسة حلول الأفق للأعمال"), vatNumber: arg("vat", "399999999900003"), crn: arg("crn", "1010010000"),
  address: { street: "King Fahd Road", building: "1234", district: "Al Olaya", city: "Riyadh", postalCode: "12211" },
};

const saudiCo: HqZatcaClient = {
  name: "Gulf Projects Co", nameAr: "شركة مشاريع الخليج", isCompany: true, vatNumber: "300000000000003", country: "Saudi Arabia",
  addressLine1: "Prince Sultan Street", buildingNo: "2322", district: "Al-Murabba", town: "Riyadh", postcode: "23333",
};
const ukCo: HqZatcaClient = { name: "Matrix Infotech Ltd", isCompany: true, companyNo: "01234567", country: "United Kingdom", addressLine1: "1 High Street", town: "London", postcode: "SW1A 1AA" };
const person: HqZatcaClient = { name: "Ahmed Ali", country: "Saudi Arabia" };

type Doc = { name: string; input: (icv: number, pih: string) => ZatcaInvoiceInput };

const shop = (profile: "STANDARD" | "SIMPLIFIED", kind: ZatcaInvoiceInput["kind"]): Doc => ({
  name: `shop ${profile.toLowerCase()} ${kind.toLowerCase().replace("_", " ")}`,
  input: (icv, pih) => ({
    profile, kind, number: `POS-${icv}`, uuid: randomUUID(), issuedAt: new Date(), icv, pih, seller,
    buyer: profile === "STANDARD" ? { name: "Sample Buyer Co", vatNumber: "300000000000003", address: { street: "Prince Sultan", building: "2322", district: "Al-Murabba", city: "Riyadh", postalCode: "23333" } } : null,
    billingReference: kind === "INVOICE" ? null : "POS-1", reason: kind === "INVOICE" ? null : kind === "CREDIT_NOTE" ? "Goods returned" : "Price corrected",
    paymentMeans: "10", totalHalalas: 115_00,
    lines: [{ name: "Sample item", quantity: 1, unit: "PCE", grossHalalas: 115_00, category: "S", rateBp: 1500 }],
  }),
});

const hq = (name: string, d: Omit<Parameters<typeof hqZatcaInput>[0], "uuid" | "icv" | "pih" | "seller" | "issuedAt" | "number">): Doc => ({
  name, input: (icv, pih) => hqZatcaInput({ ...d, number: `HQ-${icv}`, uuid: randomUUID(), issuedAt: new Date(), icv, pih, seller }),
});

const docs: Doc[] = [
  shop("STANDARD", "INVOICE"), shop("STANDARD", "CREDIT_NOTE"), shop("STANDARD", "DEBIT_NOTE"),
  shop("SIMPLIFIED", "INVOICE"), shop("SIMPLIFIED", "CREDIT_NOTE"), shop("SIMPLIFIED", "DEBIT_NOTE"),
  {
    name: "shop simplified: weighed goods, mixed VAT, rounding",
    input: (icv, pih) => ({
      profile: "SIMPLIFIED", kind: "INVOICE", number: `POS-${icv}`, uuid: randomUUID(), issuedAt: new Date(), icv, pih, seller, buyer: null,
      paymentMeans: "48", totalHalalas: 2_399 + 1_150 + 899,
      lines: [
        { name: "Tomatoes", quantity: 1.235, unit: "KGM", grossHalalas: 2_399, category: "S", rateBp: 1500 },
        { name: "Bread", quantity: 1, unit: "PCE", grossHalalas: 1_150, category: "S", rateBp: 1500 },
        { name: "Medicine", quantity: 1, unit: "PCE", grossHalalas: 899, category: "Z", rateBp: 0, exemption: ["VATEX-SA-35", "Medicines and medical equipment"] },
      ],
    }),
  },
  hq("HQ standard: Saudi company, standard + exempt + out of scope lines", {
    kind: "INVOICE", client: saudiCo, currency: "SAR", sarRate: 1, totalMinor: 1_150_00 + 200_00 + 50_00,
    lines: [
      { description: "Website build, phase 1", quantity: 1, amountMinor: 1_000_00, taxPct: 15 },
      { description: "Finance charge", quantity: 1, amountMinor: 200_00, taxPct: 0, vatCode: "VATEX-SA-29" },
      { description: "Government fee passed on", quantity: 1, amountMinor: 50_00, taxPct: 0, vatCode: "VATEX-SA-OOS" },
    ],
  }),
  hq("HQ standard credit note: partial credit", {
    kind: "CREDIT_NOTE", client: saudiCo, currency: "SAR", sarRate: 1, totalMinor: 230_00, billingReference: "HQ-8", reason: "Discount agreed after delivery",
    lines: [{ description: "Credit: Website build, phase 1", quantity: 1, amountMinor: 200_00, taxPct: 15 }],
  }),
  hq("HQ standard: US dollars", {
    kind: "INVOICE", client: saudiCo, currency: "USD", sarRate: 3.75, totalMinor: 575_00,
    lines: [{ description: "Software licence, 12 months", quantity: 5, amountMinor: 500_00, taxPct: 15 }],
  }),
  hq("HQ standard: client abroad, export of services and goods", {
    kind: "INVOICE", client: ukCo, currency: "SAR", sarRate: 1, totalMinor: 3_000_00,
    lines: [
      { description: "Support, December", quantity: 10.5, amountMinor: 2_000_00, taxPct: 0 },
      { description: "Barcode scanner", quantity: 2, amountMinor: 1_000_00, taxPct: 0, goods: true },
    ],
  }),
  hq("HQ simplified: a person", {
    kind: "INVOICE", client: person, currency: "SAR", sarRate: 1, totalMinor: 345_00,
    lines: [{ description: "Laptop repair", quantity: 1, amountMinor: 300_00, taxPct: 15 }],
  }),
  hq("HQ simplified credit note", {
    kind: "CREDIT_NOTE", client: person, currency: "SAR", sarRate: 1, totalMinor: 115_00, billingReference: "HQ-12", reason: "Part refund",
    lines: [{ description: "Credit: Laptop repair", quantity: 1, amountMinor: 100_00, taxPct: 15 }],
  }),
];

const show = (name: string, r: ZatcaResult) => {
  const bad = r.errors.length > 0 || /ERROR|NOT_|REJECT/.test(r.status);
  console.log(`${bad ? "FAIL" : "ok  "} ${name}: ${r.status} (HTTP ${r.httpStatus})`);
  for (const e of r.errors) console.log(`       error ${e.code}: ${e.message}`);
  for (const w of r.warnings) console.log(`       warning ${w.code}: ${w.message}`);
  return !bad;
};

async function main() {
  console.log(`ZATCA ${env}: seller VAT ${seller.vatNumber}`);
  const keys = generateKeys();
  const csr = buildCsr(env, {
    commonName: "HorizonHQ-Test", solution: "MatrixPOS", model: "Web", serial: randomUUID(), vatNumber: seller.vatNumber,
    organization: "Horizon Business Solutions", branch: "Head office", location: "Riyadh", industry: "IT services", standard: true, simplified: true,
  }, keys.privateKeyPem);
  const api = zatcaApi(env);
  const compliance = await api.complianceCsid(csr, otp);
  console.log(`ok   compliance CSID (request ${compliance.requestID})`);
  const csid: Csid = { certificate: tokenCertificate(compliance.binarySecurityToken), privateKeyPem: keys.privateKeyPem };

  let pih = FIRST_PIH, icv = 0, allOk = true;
  for (const d of docs) {
    const signed = signInvoice(d.input(++icv, pih), csid);
    const uuid = /<cbc:UUID>([^<]+)<\/cbc:UUID>/.exec(signed.xml)![1];
    allOk = show(d.name, await api.complianceCheck(compliance.binarySecurityToken, compliance.secret, { hash: signed.hash, uuid, xml: signed.xml })) && allOk;
    pih = signed.hash;
  }

  // The production certificate, then a real clearance and report with it. The developer portal sandbox may refuse
  // some of these; the simulation is the full rehearsal of production.
  try {
    const prod = await api.productionCsid(compliance.binarySecurityToken, compliance.secret, compliance.requestID);
    console.log("ok   production CSID");
    const live: Csid = { certificate: tokenCertificate(prod.binarySecurityToken), privateKeyPem: keys.privateKeyPem };
    for (const [d, clear] of [[docs[7], true], [docs[11], false]] as const) {
      const signed = signInvoice(d.input(++icv, pih), live);
      const uuid = /<cbc:UUID>([^<]+)<\/cbc:UUID>/.exec(signed.xml)![1];
      const payload = { hash: signed.hash, uuid, xml: signed.xml };
      allOk = show(`${clear ? "clearance" : "reporting"}: ${d.name}`, clear ? await api.clear(prod.binarySecurityToken, prod.secret, payload) : await api.report(prod.binarySecurityToken, prod.secret, payload)) && allOk;
      pih = signed.hash;
    }
  } catch (e) {
    console.log(`note production CSID / clearance not available here: ${e instanceof Error ? e.message : e}`);
    if (env !== "SANDBOX") allOk = false;
  }
  console.log(allOk ? "\nAll accepted." : "\nSome documents were rejected: see above.");
  process.exit(allOk ? 0 : 1);
}

main().catch((e) => { console.error(e); process.exit(1); });
