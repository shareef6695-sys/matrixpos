import { requireAdmin } from "@/lib/server/auth";
import { orgRegion } from "@/lib/server/region";
import { db } from "@/lib/server/db";
import { PageHeader } from "@/components/admin";
import { ProductForm } from "../ProductForm";
import { getT } from "@/lib/i18n/server";
import { productAccountOptions } from "@/lib/server/accounting";

export const metadata = { title: "Add product" };

export default async function NewProduct() {
  const t = await getT();
  const s = await requireAdmin();
  const [categories, suppliers] = await Promise.all([
    db.category.findMany({ where: { organizationId: s.orgId }, orderBy: { name: "asc" } }),
    db.supplier.findMany({ where: { organizationId: s.orgId }, orderBy: { name: "asc" } }),
  ]);
  return <div><PageHeader title={t("Add product")} /><ProductForm categories={categories} suppliers={suppliers} region={await orgRegion(s.orgId)} books={await productAccountOptions(s.orgId)} /></div>;
}
