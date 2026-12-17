import React, { useCallback, useEffect, useState } from "react";
import { clinicApi } from "../../api/client";
import type { PortalText } from "../../i18n/portalText";
import {
  AccountCreateSchema,
  AccountEditSchema,
} from "../../schemas/clinicSchemas";
import type { User } from "../../types/api";
import { AsyncStateView } from "../AsyncStateView";
import type { AdminData } from "./AdminShell";

interface Props {
  t: PortalText;
  data: AdminData;
}

type Tab = "Customer" | "Staff";
type FieldErrors = Record<string, string[] | undefined>;

export const AccountsPage: React.FC<Props> = ({ t, data }) => {
  const a = t.admin.accounts;
  const [tab, setTab] = useState<Tab>("Customer");
  const [users, setUsers] = useState<User[]>([]);
  const [status, setStatus] = useState<"loading" | "success" | "error">(
    "loading",
  );
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    kind: "ok" | "err";
    text: string;
  } | null>(null);

  // add form
  const empty = {
    name: "",
    email: "",
    password: "",
    phone: "",
    displayName: "",
  };
  const [form, setForm] = useState(empty);
  const [errors, setErrors] = useState<FieldErrors>({});

  // edit + remove state
  const [editing, setEditing] = useState<User | null>(null);
  const [edit, setEdit] = useState(empty);
  const [editErrors, setEditErrors] = useState<FieldErrors>({});
  const [confirmId, setConfirmId] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      setUsers(await clinicApi.listUsers());
      setError(null);
      setStatus("success");
    } catch (err) {
      setError(err instanceof Error ? err.message : t.errorDefault);
      setStatus("error");
    }
  }, [t.errorDefault]);

  useEffect(() => {
    void load();
  }, [load]);

  const shown = users.filter((u) => u.role === tab);
  const fail = (err: unknown) =>
    setNotice({
      kind: "err",
      text: err instanceof Error ? err.message : a.failed,
    });
  const refresh = async () => {
    await load();
    await data.reload(); // keeps the Team page's staff list up to date
  };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const parsed = AccountCreateSchema.safeParse({ ...form, role: tab });
    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors);
      return;
    }
    setErrors({});
    try {
      const d = parsed.data;
      const created = await clinicApi.createAccount({
        role: d.role,
        name: d.name,
        email: d.email,
        password: d.password,
        phone: d.phone || undefined,
        display_name:
          d.role === "Staff" ? d.displayName || undefined : undefined,
      });
      setForm(empty);
      setNotice({ kind: "ok", text: a.added(created.name) });
      await refresh();
    } catch (err) {
      fail(err);
    }
  };

  const startEdit = (u: User) => {
    setEditing(u);
    setEditErrors({});
    setConfirmId(null);
    setEdit({
      name: u.name,
      email: u.email,
      password: "",
      phone: u.phone ?? "",
      displayName: u.display_name ?? "",
    });
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const parsed = AccountEditSchema.safeParse(edit);
    if (!parsed.success) {
      setEditErrors(parsed.error.flatten().fieldErrors);
      return;
    }
    setEditErrors({});
    try {
      const d = parsed.data;
      await clinicApi.updateAccount(editing.id, {
        name: d.name,
        email: d.email,
        phone: d.phone ?? "",
        ...(editing.role === "Staff"
          ? { display_name: d.displayName ?? "" }
          : {}),
        ...(d.password ? { password: d.password } : {}),
      });
      setNotice({ kind: "ok", text: a.saved(d.name) });
      setEditing(null);
      await refresh();
    } catch (err) {
      fail(err);
    }
  };

  const remove = async (u: User) => {
    try {
      await clinicApi.deleteAccount(u.id);
      setConfirmId(null);
      setNotice({ kind: "ok", text: a.removed(u.name) });
      await refresh();
    } catch (err) {
      setConfirmId(null);
      fail(err);
    }
  };

  const err = (errs: FieldErrors, key: string, id: string) =>
    errs[key] && (
      <p id={`${id}-err`} role="alert" className="pp-error">
        {errs[key]![0]}
      </p>
    );
  const attrs = (errs: FieldErrors, key: string, id: string) => ({
    id,
    "aria-invalid": errs[key] ? (true as const) : undefined,
    "aria-describedby": errs[key] ? `${id}-err` : undefined,
  });

  const isStaff = tab === "Staff";

  return (
    <>
      <header className="pp-page-head">
        <p className="pp-eyebrow">{t.admin.breadcrumbRoot}</p>
        <h1 id="pp-page-title" tabIndex={-1} className="pp-h1">
          {a.title}
        </h1>
        <p className="pp-lead">{a.subtitle}</p>
      </header>

      <div className="pp-tabs" role="group" aria-label={a.title}>
        {(["Customer", "Staff"] as Tab[]).map((k) => (
          <button
            key={k}
            type="button"
            className={`pp-tab${tab === k ? " is-active" : ""}`}
            aria-pressed={tab === k}
            onClick={() => {
              setTab(k);
              setEditing(null);
              setConfirmId(null);
              setErrors({});
            }}
          >
            {k === "Customer" ? a.tabPatients : a.tabStaff}
            <span className="pp-tab-count">
              {" "}
              {users.filter((u) => u.role === k).length}
            </span>
          </button>
        ))}
      </div>

      <div role="status" aria-live="polite">
        {notice && (
          <p className={notice.kind === "ok" ? "pp-note-ok" : "pp-error"}>
            {notice.text}
          </p>
        )}
      </div>

      <div className="pp-two-col">
        <section className="pp-card" aria-labelledby="ad-acc-list-h">
          <h2 id="ad-acc-list-h" className="pp-h2">
            {a.listTitle(shown.length)}
          </h2>
          <AsyncStateView
            status={status}
            loadingMessage={t.loading}
            emptyMessage=""
            errorMessage={error ?? t.errorDefault}
            retryLabel={t.retry}
            onRetry={() => void load()}
          >
            {shown.length === 0 ? (
              <p className="pp-muted">{a.empty}</p>
            ) : (
              <ul className="pp-timeline">
                {shown.map((u) => (
                  <li key={u.id} className="pp-timeline-row">
                    <span className="pp-time-col">#{u.id}</span>
                    <div className="pp-row-main">
                      <p className="pp-row-title">{u.display_name || u.name}</p>
                      <p className="pp-row-meta">
                        {u.display_name && u.display_name !== u.name
                          ? `${u.name} · `
                          : ""}
                        {u.email}
                        {u.phone ? ` · ${u.phone}` : ""}
                      </p>

                      {editing?.id === u.id && (
                        <form
                          onSubmit={(e) => void save(e)}
                          noValidate
                          className="pp-form pp-resched"
                        >
                          <h3 className="pp-h3">{a.editTitle(u.name)}</h3>
                          <div className="pp-field">
                            <label htmlFor="ad-e-name" className="pp-label">
                              {a.name}
                            </label>
                            <input
                              {...attrs(editErrors, "name", "ad-e-name")}
                              className="pp-input"
                              value={edit.name}
                              onChange={(e) =>
                                setEdit({ ...edit, name: e.target.value })
                              }
                            />
                            {err(editErrors, "name", "ad-e-name")}
                          </div>
                          {u.role === "Staff" && (
                            <div className="pp-field">
                              <label htmlFor="ad-e-disp" className="pp-label">
                                {a.displayName}
                              </label>
                              <input
                                {...attrs(
                                  editErrors,
                                  "displayName",
                                  "ad-e-disp",
                                )}
                                className="pp-input"
                                value={edit.displayName}
                                onChange={(e) =>
                                  setEdit({
                                    ...edit,
                                    displayName: e.target.value,
                                  })
                                }
                              />
                              {err(editErrors, "displayName", "ad-e-disp")}
                            </div>
                          )}
                          <div className="pp-field">
                            <label htmlFor="ad-e-email" className="pp-label">
                              {a.email}
                            </label>
                            <input
                              {...attrs(editErrors, "email", "ad-e-email")}
                              className="pp-input"
                              type="email"
                              value={edit.email}
                              onChange={(e) =>
                                setEdit({ ...edit, email: e.target.value })
                              }
                            />
                            {err(editErrors, "email", "ad-e-email")}
                          </div>
                          <div className="pp-field">
                            <label htmlFor="ad-e-phone" className="pp-label">
                              {a.phone}
                            </label>
                            <input
                              {...attrs(editErrors, "phone", "ad-e-phone")}
                              className="pp-input"
                              type="tel"
                              value={edit.phone}
                              onChange={(e) =>
                                setEdit({ ...edit, phone: e.target.value })
                              }
                            />
                            {err(editErrors, "phone", "ad-e-phone")}
                          </div>
                          <div className="pp-field">
                            <label htmlFor="ad-e-pass" className="pp-label">
                              {a.passwordNew}
                            </label>
                            <input
                              {...attrs(editErrors, "password", "ad-e-pass")}
                              className="pp-input"
                              type="password"
                              autoComplete="new-password"
                              value={edit.password}
                              onChange={(e) =>
                                setEdit({ ...edit, password: e.target.value })
                              }
                            />
                            {err(editErrors, "password", "ad-e-pass")}
                          </div>
                          <div className="pp-actions">
                            <button
                              type="submit"
                              className="pp-btn pp-btn-primary"
                            >
                              {a.save}
                            </button>
                            <button
                              type="button"
                              className="pp-btn pp-btn-secondary"
                              onClick={() => setEditing(null)}
                            >
                              {a.cancel}
                            </button>
                          </div>
                        </form>
                      )}

                      {confirmId === u.id && (
                        <div className="pp-confirm-row" role="alert">
                          <p>{a.confirmRemove(u.name)}</p>
                          <button
                            type="button"
                            className="pp-btn pp-btn-danger"
                            onClick={() => void remove(u)}
                          >
                            {a.confirmYes}
                          </button>
                          <button
                            type="button"
                            className="pp-btn pp-btn-secondary"
                            onClick={() => setConfirmId(null)}
                          >
                            {a.cancel}
                          </button>
                        </div>
                      )}
                    </div>
                    <span className="pp-row-actions">
                      <button
                        type="button"
                        className="pp-btn pp-btn-secondary"
                        onClick={() => startEdit(u)}
                      >
                        {a.edit(u.name)}
                      </button>
                      <button
                        type="button"
                        className="pp-btn pp-btn-secondary"
                        onClick={() => {
                          setEditing(null);
                          setConfirmId(u.id);
                        }}
                      >
                        {a.remove(u.name)}
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </AsyncStateView>
        </section>

        <section className="pp-card" aria-labelledby="ad-acc-new-h">
          <h2 id="ad-acc-new-h" className="pp-h2">
            {a.addTitle(isStaff)}
          </h2>
          <form onSubmit={(e) => void add(e)} noValidate className="pp-form">
            <div className="pp-field">
              <label htmlFor="ad-n-name" className="pp-label">
                {a.name}
              </label>
              <input
                {...attrs(errors, "name", "ad-n-name")}
                className="pp-input"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
              {err(errors, "name", "ad-n-name")}
            </div>
            {isStaff && (
              <div className="pp-field">
                <label htmlFor="ad-n-disp" className="pp-label">
                  {a.displayName}
                </label>
                <input
                  {...attrs(errors, "displayName", "ad-n-disp")}
                  className="pp-input"
                  value={form.displayName}
                  onChange={(e) =>
                    setForm({ ...form, displayName: e.target.value })
                  }
                />
                {err(errors, "displayName", "ad-n-disp")}
              </div>
            )}
            <div className="pp-field">
              <label htmlFor="ad-n-email" className="pp-label">
                {a.email}
              </label>
              <input
                {...attrs(errors, "email", "ad-n-email")}
                className="pp-input"
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
              {err(errors, "email", "ad-n-email")}
            </div>
            <div className="pp-field">
              <label htmlFor="ad-n-phone" className="pp-label">
                {a.phone}
              </label>
              <input
                {...attrs(errors, "phone", "ad-n-phone")}
                className="pp-input"
                type="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
              {err(errors, "phone", "ad-n-phone")}
            </div>
            <div className="pp-field">
              <label htmlFor="ad-n-pass" className="pp-label">
                {a.password}
              </label>
              <input
                {...attrs(errors, "password", "ad-n-pass")}
                className="pp-input"
                type="password"
                autoComplete="new-password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
              {err(errors, "password", "ad-n-pass")}
            </div>
            {isStaff && <p className="pp-muted pp-small">{a.newStaffHint}</p>}
            <div className="pp-actions">
              <button type="submit" className="pp-btn pp-btn-primary">
                {a.add}
              </button>
            </div>
          </form>
        </section>
      </div>
    </>
  );
};
