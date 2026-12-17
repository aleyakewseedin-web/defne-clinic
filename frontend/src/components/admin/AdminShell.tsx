import React, { useCallback, useEffect, useState } from "react";
import { clinicApi } from "../../api/client";
import { portalText } from "../../i18n/portalText";
import type { Language } from "../../i18n/translations";
import type {
  BookingReport,
  OpeningHours,
  Service,
  StaffPublic,
  User,
} from "../../types/api";
import { AccountProfilePage } from "../portal/AccountProfilePage";
import { PortalShell } from "../portal/PortalShell";
import { useHashPage } from "../portal/useHashPage";
import { AccountsPage } from "./AccountsPage";
import { HoursPage } from "./HoursPage";
import { OverviewPage } from "./OverviewPage";
import { ReportsPage } from "./ReportsPage";
import { ServicesPage } from "./ServicesPage";
import { TeamPage } from "./TeamPage";
const ADMIN_PAGES = [
  "overview",
  "services",
  "hours",
  "team",
  "accounts",
  "reports",
  "profile",
] as const;
export type AdminPage = (typeof ADMIN_PAGES)[number];

/** What the administrator pages share: loaded once here and reloaded after a change. */
export interface AdminData {
  services: Service[];
  /** Staff directory, reloaded after accounts or assignments change. */
  staff: StaffPublic[];
  report: BookingReport | null;
  hours: OpeningHours[];
  status: "loading" | "success" | "error";
  error: string | null;
  reload: () => Promise<void>;
}

interface Props {
  user: User;
  lang: Language;
  onLangChange: (lang: Language) => void;
  onSignOut: () => void;
  onProfileUpdated: (updated: User) => void;
  /** Lets the app refresh the service list other screens use after a change. */
  onServicesChanged: () => Promise<void>;
}

export const AdminShell: React.FC<Props> = ({
  user,
  lang,
  onLangChange,
  onSignOut,
  onProfileUpdated,
  onServicesChanged,
}) => {
  const t = portalText[lang];
  const [page, navigate] = useHashPage<AdminPage>(ADMIN_PAGES, "overview");

  const [services, setServices] = useState<Service[]>([]);
  const [staff, setStaff] = useState<StaffPublic[]>([]);
  const [report, setReport] = useState<BookingReport | null>(null);
  const [hours, setHours] = useState<OpeningHours[]>([]);
  const [status, setStatus] = useState<AdminData["status"]>("loading");
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const [svc, rep, hrs, stf] = await Promise.all([
        clinicApi.listServices(false),
        clinicApi.getBookingReport(),
        clinicApi.listOpeningHours(),
        clinicApi.listStaff(),
      ]);
      setServices(svc);
      setReport(rep);
      setHours(hrs);
      setStaff(stf);
      setError(null);
      setStatus("success");
    } catch (err) {
      setError(err instanceof Error ? err.message : t.errorDefault);
      setStatus("error");
    }
  }, [t.errorDefault]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const data: AdminData = {
    services,
    staff,
    report,
    hours,
    status,
    error,
    reload,
  };
  const go = (id: string) => navigate(id as AdminPage);

  return (
    <PortalShell
      navLabel={t.admin.navLabel}
      items={ADMIN_PAGES.map((id) => ({ id, label: t.admin.nav[id] }))}
      page={page}
      onNavigate={go}
      accountLabel={t.admin.accountLabel}
      userName={user.display_name || user.name}
      signOutLabel={t.signOut}
      onSignOut={onSignOut}
      breadcrumbRoot={t.admin.breadcrumbRoot}
      pageLabel={t.admin.nav[page]}
      clinicName={t.clinicName}
      timezoneName={t.timezoneName}
      languageLabel={t.language}
      lang={lang}
      onLangChange={onLangChange}
    >
      {page === "overview" && (
        <OverviewPage
          t={t}
          data={data}
          staffCount={staff.length}
          onNavigate={go}
        />
      )}
      {page === "services" && (
        <ServicesPage
          t={t}
          data={data}
          staffMembers={staff}
          onServicesChanged={onServicesChanged}
        />
      )}
      {page === "hours" && <HoursPage t={t} data={data} />}
      {page === "team" && <TeamPage t={t} data={data} staffMembers={staff} />}
      {page === "accounts" && <AccountsPage t={t} data={data} />}
      {page === "reports" && <ReportsPage t={t} data={data} />}
      {page === "profile" && (
        <AccountProfilePage
          user={user}
          t={t}
          roleLabel={t.admin.accountLabel}
          onProfileUpdated={onProfileUpdated}
        />
      )}
    </PortalShell>
  );
};
