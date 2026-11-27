"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Switch } from "@/components/ui/Switch";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { notify } from "@/lib/notify";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import {
  agencyLogoHref,
  attachAgencyMerchants,
  detachAgencyMerchants,
  disableAgency,
  enableAgency,
  fetchAgencyMembers,
  fetchAgencyProfile,
  fetchAttachableMerchants,
  saveAgencySettings,
  uploadAgencyLogo,
  type AgencyMember,
  type AgencyProfile,
} from "@/lib/api/agency";

const errMsg = (e: unknown, fb: string) => (e instanceof Error ? e.message : fb);

/**
 * Agency card (127) on `/users/[id]/affiliate` — staff only (`agencies.manage`).
 * Renders nothing when the caller lacks the permission (the query is refused).
 */
export function AgencyCard({ userId, code }: { userId: string; code: string | null }) {
  const router = useAppRouter();
  const [p, setP] = React.useState<AgencyProfile | null>(null);
  const [denied, setDenied] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [billing, setBilling] = React.useState(false);
  const [logo, setLogo] = React.useState<string | null>(null);
  const [dial, setDial] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [members, setMembers] = React.useState<AgencyMember[]>([]);
  const [q, setQ] = React.useState("");
  const [found, setFound] = React.useState<AgencyMember[]>([]);
  const [picked, setPicked] = React.useState<Set<string>>(new Set());

  const apply = React.useCallback((x: AgencyProfile) => {
    setP(x);
    setBilling(x.billingOnAgency);
    setLogo(x.logoPath);
    setDial(x.contactDial ?? "");
    setPhone(x.contactPhone ?? "");
  }, []);

  const loadMembers = React.useCallback(async () => {
    try {
      setMembers((await fetchAgencyMembers(userId, null, 1, 50)).items);
    } catch {
      /* non-fatal */
    }
  }, [userId]);

  React.useEffect(() => {
    let live = true;
    fetchAgencyProfile(userId)
      .then((x) => {
        if (!live) return;
        apply(x);
        if (x.isAgency) void loadMembers();
      })
      .catch(() => live && setDenied(true));
    return () => {
      live = false;
    };
  }, [userId, apply, loadMembers]);

  if (denied || !p) return null;

  const run = async <T,>(fn: () => Promise<T>, ok: string): Promise<T | null> => {
    setBusy(true);
    try {
      const r = await fn();
      notify.success(ok);
      return r;
    } catch (e) {
      notify.error(errMsg(e, "Something went wrong"));
      return null;
    } finally {
      setBusy(false);
    }
  };

  const toggle = async () => {
    if (p.isAgency && p.active && !window.confirm("Disable this agency? Its merchants keep their link but lose agency billing, profiles and branding.")) return;
    const r = await run(
      () => (p.isAgency && p.active ? disableAgency(userId) : enableAgency(userId)),
      p.isAgency && p.active ? "Agency disabled" : "Agency enabled",
    );
    if (r) {
      apply(r);
      void loadMembers();
    }
  };

  const save = async () => {
    const r = await run(
      () =>
        saveAgencySettings({
          userId,
          billingOnAgency: billing,
          logoPath: logo,
          contactDial: dial.trim() || null,
          contactPhone: phone.trim() || null,
        }),
      "Agency settings saved",
    );
    if (r) apply(r);
  };

  const onLogo = async (f: File | undefined) => {
    if (!f) return;
    const path = await run(() => uploadAgencyLogo(f), "Logo uploaded (save to apply)");
    if (path) setLogo(path);
  };

  const search = async () => {
    try {
      setFound(await fetchAttachableMerchants(q.trim() || null));
    } catch (e) {
      notify.error(errMsg(e, "Search failed"));
    }
  };

  const attach = async () => {
    const r = await run(() => attachAgencyMerchants(userId, [...picked]), "Merchants attached");
    if (!r) return;
    if (r.skipped.length) notify.error(r.skipped.join("\n"));
    setPicked(new Set());
    setFound([]);
    void loadMembers();
    apply(await fetchAgencyProfile(userId));
  };

  const detach = async (id: string) => {
    if (!window.confirm("Detach this merchant from the agency?")) return;
    const r = await run(() => detachAgencyMerchants(userId, [id]), "Merchant detached");
    if (r) {
      void loadMembers();
      apply(await fetchAgencyProfile(userId));
    }
  };

  const link =
    (p.code ?? code) && typeof window !== "undefined"
      ? `${window.location.origin}/register/${p.code ?? code}`
      : null;
  const live = p.isAgency && p.active;

  return (
    <Card solid>
      <CardHeader>
        <CardTitle>Agency</CardTitle>
      </CardHeader>
      <CardBody className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-[var(--text-muted)]">
            {live
              ? "This account is an agency: it sees only its own merchants."
              : "Turn this account into an agency. It needs a referral code first (its branded link)."}
          </p>
          <Button
            variant={live ? "outline" : "primary"}
            loading={busy}
            disabled={!live && !(p.code ?? code)}
            onClick={() => void toggle()}
          >
            {live ? "Disable agency" : "Enable agency"}
          </Button>
        </div>

        {live ? (
          <>
            <div className="flex items-start justify-between gap-4 rounded-[var(--radius-md)] border border-[var(--border)] p-3">
              <div>
                <div className="text-sm font-medium">Billing on agency</div>
                <p className="text-xs text-[var(--text-muted)]">
                  OFF: each merchant pays its own fees. ON: this agency pays the fees of
                  its merchants&apos; new orders (existing orders keep their payer).
                </p>
              </div>
              <Switch checked={billing} onCheckedChange={setBilling} aria-label="Billing on agency" />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <div className="text-xs font-medium">Logo (JPG/PNG/WebP, max 2MB)</div>
                {logo ? (
                  // eslint-disable-next-line @next/next/no-img-element -- remote API origin
                  <img src={agencyLogoHref(logo) ?? ""} alt="Agency logo" className="h-16 w-auto max-w-[200px] object-contain" />
                ) : null}
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => void onLogo(e.target.files?.[0])} />
                {logo ? (
                  <Button size="sm" variant="outline" onClick={() => setLogo(null)}>
                    Remove logo
                  </Button>
                ) : null}
              </div>
              <div className="flex gap-2">
                <Input label="Dial code" value={dial} maxLength={6} onChange={(e) => setDial(e.target.value.replace(/[^\d+]/g, ""))} placeholder="966" />
                <Input label="Contact phone" value={phone} maxLength={20} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))} placeholder="570473343" />
              </div>
            </div>

            {link ? (
              <div className="text-xs text-[var(--text-muted)]">
                Branded link: <code className="break-all">{link}</code>
              </div>
            ) : null}

            <div>
              <Button loading={busy} onClick={() => void save()}>
                Save agency settings
              </Button>
            </div>

            <div className="flex flex-col gap-3 border-t border-[var(--border)] pt-4">
              <div className="flex items-center justify-between gap-3">
                <div className="text-sm font-medium">
                  Merchants ({p.memberCount}/{p.maxMembers})
                </div>
                <Button size="sm" variant="outline" onClick={() => router.push(`/users?agencyId=${userId}`)}>
                  View merchants
                </Button>
              </div>
              <ul className="flex flex-col divide-y divide-[var(--border)] text-sm">
                {members.map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0 truncate">
                      #{m.id} · {m.name} <span className="text-[var(--text-muted)]">{m.email}</span>
                    </span>
                    <Button size="sm" variant="outline" onClick={() => void detach(m.id)}>
                      Detach
                    </Button>
                  </li>
                ))}
              </ul>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <Input label="Attach merchants (no agency yet)" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, email or phone" onKeyDown={(e) => e.key === "Enter" && void search()} />
                <Button variant="secondary" onClick={() => void search()}>
                  Search
                </Button>
              </div>
              {found.length ? (
                <>
                  <ul className="flex flex-col gap-1 text-sm">
                    {found.map((m) => (
                      <li key={m.id}>
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={picked.has(m.id)}
                            onChange={(e) =>
                              setPicked((s) => {
                                const n = new Set(s);
                                if (e.target.checked) n.add(m.id);
                                else n.delete(m.id);
                                return n;
                              })
                            }
                          />
                          #{m.id} · {m.name} <span className="text-[var(--text-muted)]">{m.email}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                  <div>
                    <Button loading={busy} disabled={picked.size === 0} onClick={() => void attach()}>
                      Attach {picked.size || ""}
                    </Button>
                  </div>
                </>
              ) : null}
            </div>
          </>
        ) : null}
      </CardBody>
    </Card>
  );
}
