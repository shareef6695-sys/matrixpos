import QRCode from "qrcode";
import { requireHq, TWO_STEP_ROLES } from "@/lib/server/hq";
import { db } from "@/lib/server/db";
import { PageHeader } from "@/components/admin";
import { SimpleForm } from "@/components/SimpleForm";
import { changePassword, disableTotp } from "@/lib/server/actions/account";
import { otpauthUrl } from "@/lib/server/totp";
import { openSecret } from "@/lib/server/secret-box";
import { fmtDate } from "@/lib/dates";
import { ROLE_LABEL } from "@/lib/hq/roles";
import { TotpSetup } from "@/app/admin/account/TotpSetup";

export const metadata = { title: "My account" };

/** Each HQ user's own sign-in: two-step sign-in (required for owner, managers and accounts) and password. */
export default async function HqAccount({ searchParams }: { searchParams: Promise<{ setup?: string }> }) {
  const h = await requireHq(undefined, { setup: true });
  const { setup } = await searchParams;
  const [user, settings] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: h.userId } }),
    db.hqSettings.findUnique({ where: { id: "hq" }, select: { require2fa: true } }),
  ]);
  const required = (settings?.require2fa ?? true) && TWO_STEP_ROLES.includes(h.role);
  const pendingSecret = !user.totpEnabledAt && user.totpSecret ? openSecret(user.totpSecret) : null;
  const qr = pendingSecret && user.email ? await QRCode.toDataURL(otpauthUrl(pendingSecret, user.email), { margin: 1, width: 360 }) : null;
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="My account" sub={`${user.name} · ${user.email ?? ""} · ${ROLE_LABEL[h.role].name}`} />
      {setup && !user.totpEnabledAt && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          Turn on two-step sign-in to carry on. As {ROLE_LABEL[h.role].name.toLowerCase()} you can see the money and staff records, so the owner requires it.
        </div>
      )}
      <div className="card">
        <h2 className="mb-1 font-semibold">Two-step sign-in</h2>
        <p className="mb-4 text-sm text-slate-600">
          A code from your phone as well as your password when you sign in. {required ? "Required for your role." : "Strongly recommended."}
        </p>
        {user.totpEnabledAt ? (
          <div className="space-y-3">
            <p className="text-sm"><span className="badge bg-emerald-100 text-emerald-800">On</span> since {fmtDate(user.totpEnabledAt)}</p>
            {!required && (
              <SimpleForm action={disableTotp} submit="Turn off two-step sign-in" className="flex flex-wrap items-start gap-2 [&>button]:w-auto [&>button]:py-2">
                <input name="password" type="password" className="input w-56" placeholder="Your password" autoComplete="current-password" required aria-label="Your password" />
              </SimpleForm>
            )}
          </div>
        ) : <TotpSetup qr={qr} secret={pendingSecret} />}
      </div>
      <div className="card">
        <h2 className="mb-3 font-semibold">Change password</h2>
        <SimpleForm action={changePassword} submit="Change password" className="grid gap-3 sm:grid-cols-3 [&>button]:sm:col-span-3 [&>button]:sm:w-auto [&>p]:sm:col-span-3">
          <div><label className="label">Current password</label><input name="current" type="password" className="input" autoComplete="current-password" required /></div>
          <div><label className="label">New password</label><input name="password" type="password" minLength={8} className="input" autoComplete="new-password" required /></div>
          <div><label className="label">Type it again</label><input name="confirm" type="password" minLength={8} className="input" autoComplete="new-password" required /></div>
        </SimpleForm>
      </div>
    </div>
  );
}
