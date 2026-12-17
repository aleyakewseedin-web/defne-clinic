import React from "react";
import { portalText } from "../../i18n/portalText";
import type { Language } from "../../i18n/translations";
import type { User } from "../../types/api";
import { AccountProfilePage } from "../portal/AccountProfilePage";
import { PortalShell } from "../portal/PortalShell";
import { useHashPage } from "../portal/useHashPage";
import { toDateKey } from "../patient/format";
import { DashboardPage } from "./DashboardPage";
import { PatientsPage } from "./PatientsPage";
import { RemindersPage } from "./RemindersPage";
import { SchedulePage } from "./SchedulePage";
import { WalkInsPage } from "./WalkInsPage";
import { useDayView } from "./useDayView";

const STAFF_PAGES = ["dashboard", "schedule", "walkins", "patients", "reminders", "profile"] as const;
type StaffPage = (typeof STAFF_PAGES)[number];

interface Props {
  user: User;
  lang: Language;
  onLangChange: (lang: Language) => void;
  onSignOut: () => void;
  onProfileUpdated: (updated: User) => void;
}

/** The signed-in staff member's area: same sidebar layout as the patient portal, with the staff pages. */
export const StaffShell: React.FC<Props> = ({ user, lang, onLangChange, onSignOut, onProfileUpdated }) => {
  const t = portalText[lang];
  const [page, navigate] = useHashPage<StaffPage>(STAFF_PAGES, "dashboard");
  // Today's day is shared by the dashboard, walk-ins and reminders pages and by the sidebar count
  const today = useDayView(user.id, toDateKey(new Date()), t.errorDefault);
  const waiting = today.view?.walk_in_queue.filter((q) => q.status === "Waiting").length ?? 0;

  return (
    <PortalShell
      navLabel={t.staff.navLabel}
      items={STAFF_PAGES.map((id) => ({ id, label: t.staff.nav[id], badge: id === "walkins" ? waiting : undefined }))}
      page={page}
      onNavigate={(id) => navigate(id as StaffPage)}
      accountLabel={t.staff.accountLabel}
      userName={user.display_name || user.name}
      signOutLabel={t.signOut}
      onSignOut={onSignOut}
      breadcrumbRoot={t.staff.breadcrumbRoot}
      pageLabel={t.staff.nav[page]}
      clinicName={t.clinicName}
      timezoneName={t.timezoneName}
      languageLabel={t.language}
      lang={lang}
      onLangChange={onLangChange}
    >
      {page === "dashboard" && <DashboardPage user={user} lang={lang} t={t} day={today} onNavigate={(id) => navigate(id as StaffPage)} />}
      {page === "schedule" && <SchedulePage user={user} lang={lang} t={t} onChanged={() => void today.reload()} />}
      {page === "walkins" && <WalkInsPage user={user} t={t} day={today} />}
      {page === "patients" && <PatientsPage lang={lang} t={t} />}
      {page === "reminders" && <RemindersPage lang={lang} t={t} day={today} />}
      {page === "profile" && (
        <AccountProfilePage user={user} t={t} roleLabel={t.staff.accountLabel} onProfileUpdated={onProfileUpdated} />
      )}
    </PortalShell>
  );
};
