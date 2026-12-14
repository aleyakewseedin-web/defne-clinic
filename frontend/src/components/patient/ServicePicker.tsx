import React, { useEffect, useMemo, useRef, useState } from "react";
import { OtherServiceSchema } from "../../schemas/clinicSchemas";
import type { PatientText } from "../../i18n/patientText";
import type { Service } from "../../types/api";
import { paginate } from "./format";

export const PAGE_SIZE = 5;

export type ServiceChoice = { kind: "service"; id: number } | { kind: "other" } | null;

type Item =
  | { key: string; kind: "service"; service: Service }
  | { key: string; kind: "other" };

interface ServicePickerProps {
  id: string;
  label: string;
  placeholder: string;
  services: Service[];
  value: ServiceChoice;
  onChange: (choice: ServiceChoice) => void;
  error?: string | null;
  text: PatientText["picker"];
}

/**
 * A dropdown that shows 5 options per page, with "Other" as the very last option.
 * Built as the WAI-ARIA "collapsible listbox": a button opens a listbox, keyboard focus
 * moves into the list, and the active option is announced through aria-activedescendant.
 *
 * Keys: Up/Down move, Home/End jump, Page Up/Page Down change page,
 * Enter or Space choose, Escape closes. The page buttons are normal buttons after the list.
 */
export const ServicePicker: React.FC<ServicePickerProps> = ({
  id,
  label,
  placeholder,
  services,
  value,
  onChange,
  error,
  text,
}) => {
  const labelId = `${id}-label`;
  const buttonId = `${id}-button`;
  const listId = `${id}-list`;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;

  const items: Item[] = useMemo(
    () => [
      ...services.map((s): Item => ({ key: `service-${s.id}`, kind: "service", service: s })),
      { key: "other", kind: "other" },
    ],
    [services]
  );
  const pageCount = Math.max(1, Math.ceil(items.length / PAGE_SIZE));

  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selectedIdx = value
    ? items.findIndex((i) =>
        value.kind === "other" ? i.kind === "other" : i.kind === "service" && i.service.id === value.id
      )
    : -1;
  const selectedItem = selectedIdx >= 0 ? items[selectedIdx] : null;

  const page = Math.floor(activeIdx / PAGE_SIZE);
  const visible = paginate(items, page, PAGE_SIZE);
  const optionId = (idx: number) => `${id}-option-${idx}`;

  useEffect(() => {
    if (open) listRef.current?.focus();
  }, [open]);

  const openList = () => {
    setActiveIdx(selectedIdx >= 0 ? selectedIdx : 0);
    setOpen(true);
  };

  const closeList = (returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) buttonRef.current?.focus();
  };

  const choose = (idx: number) => {
    const item = items[idx];
    if (!item) return;
    onChange(item.kind === "other" ? { kind: "other" } : { kind: "service", id: item.service.id });
    closeList(true);
  };

  const move = (idx: number) => setActiveIdx(Math.max(0, Math.min(items.length - 1, idx)));
  const goToPage = (p: number) => {
    if (p >= 0 && p < pageCount) setActiveIdx(p * PAGE_SIZE);
  };

  const handleListKey = (e: React.KeyboardEvent) => {
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        move(activeIdx + 1);
        break;
      case "ArrowUp":
        e.preventDefault();
        move(activeIdx - 1);
        break;
      case "Home":
        e.preventDefault();
        move(0);
        break;
      case "End":
        e.preventDefault();
        move(items.length - 1);
        break;
      case "PageDown":
        e.preventDefault();
        goToPage(page + 1);
        break;
      case "PageUp":
        e.preventDefault();
        goToPage(page - 1);
        break;
      case "Enter":
      case " ":
        e.preventDefault();
        choose(activeIdx);
        break;
      case "Escape":
        e.preventDefault();
        closeList(true);
        break;
      default:
        break;
    }
  };

  const buttonText = !selectedItem
    ? placeholder
    : selectedItem.kind === "other"
      ? text.other
      : selectedItem.service.name;

  return (
    <div
      className="pp-select"
      ref={rootRef}
      onBlur={(e) => {
        // Close when focus leaves the whole control (button, list and page buttons)
        if (open && !rootRef.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <label id={labelId} htmlFor={buttonId} className="pp-label">
        {label}
      </label>

      <button
        id={buttonId}
        ref={buttonRef}
        type="button"
        className="pp-select-button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-labelledby={`${labelId} ${buttonId}`}
        aria-describedby={error ? errorId : undefined}
        onClick={() => (open ? closeList(false) : openList())}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!open) openList();
          }
        }}
      >
        <span className={selectedItem ? "pp-select-value" : "pp-select-value pp-placeholder"}>{buttonText}</span>
        {selectedItem?.kind === "service" && (
          <span className="pp-select-meta">{text.minutesShort(selectedItem.service.duration_minutes)}</span>
        )}
        <span className="pp-caret" aria-hidden="true">
          ▾
        </span>
      </button>

      {error && (
        <p id={errorId} role="alert" className="pp-error">
          {error}
        </p>
      )}

      {open && (
        <div className="pp-select-popup">
          <p id={hintId} className="pp-sr-only">
            {text.keysHint}
          </p>
          <ul
            id={listId}
            ref={listRef}
            role="listbox"
            tabIndex={-1}
            className="pp-options"
            aria-labelledby={labelId}
            aria-describedby={hintId}
            aria-activedescendant={optionId(activeIdx)}
            onKeyDown={handleListKey}
          >
            {visible.map((item, i) => {
              const idx = page * PAGE_SIZE + i;
              const isSelected = idx === selectedIdx;
              const isActive = idx === activeIdx;
              return (
                <li
                  key={item.key}
                  id={optionId(idx)}
                  role="option"
                  aria-selected={isSelected}
                  aria-posinset={idx + 1}
                  aria-setsize={items.length}
                  className={`pp-option${isActive ? " is-active" : ""}${isSelected ? " is-selected" : ""}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => choose(idx)}
                >
                  {item.kind === "service" ? (
                    <>
                      <span className="pp-option-name">{item.service.name}</span>
                      <span className="pp-option-meta">{text.minutesShort(item.service.duration_minutes)}</span>
                    </>
                  ) : (
                    <>
                      <span className="pp-option-name">{text.other}</span>
                      <span className="pp-option-meta">{text.otherHint}</span>
                    </>
                  )}
                </li>
              );
            })}
          </ul>

          <div className="pp-select-foot">
            <button
              type="button"
              className="pp-page-btn"
              aria-label={text.prevPage}
              title={text.prevPage}
              aria-disabled={page === 0}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => goToPage(page - 1)}
            >
              <span aria-hidden="true">←</span>
            </button>
            <span className="pp-page-info" aria-live="polite">
              {text.pageOf(page + 1, pageCount)} · {text.options(items.length)}
            </span>
            <button
              type="button"
              className="pp-page-btn"
              aria-label={text.nextPage}
              title={text.nextPage}
              aria-disabled={page >= pageCount - 1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => goToPage(page + 1)}
            >
              <span aria-hidden="true">→</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

interface OtherServiceBoxProps {
  id: string;
  services: Service[];
  value: string;
  onChange: (value: string) => void;
  onUse: (service: Service) => void;
  text: PatientText["picker"];
}

/**
 * Shown when the customer picks "Other". A booking needs a real clinic service
 * (it sets the length and who can deliver it), so what the customer types is matched
 * against the catalogue; if nothing matches they are told so instead of booking blindly.
 */
export const OtherServiceBox: React.FC<OtherServiceBoxProps> = ({ id, services, value, onChange, onUse, text }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const trimmed = value.trim();
  const parsed = OtherServiceSchema.safeParse({ text: value });
  const words = trimmed.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = parsed.success
    ? services.filter((s) => words.every((w) => s.name.toLowerCase().includes(w)))
    : [];

  return (
    <div className="pp-other">
      <label htmlFor={`${id}-input`} className="pp-label">
        {text.otherLabel}
      </label>
      <input
        id={`${id}-input`}
        ref={inputRef}
        type="text"
        className="pp-input"
        maxLength={100}
        autoComplete="off"
        placeholder={text.otherPlaceholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-describedby={`${id}-status`}
      />
      <div id={`${id}-status`} role="status" aria-live="polite" className="pp-other-status">
        {trimmed.length > 0 && !parsed.success && <p className="pp-muted">{text.otherTooShort}</p>}
        {parsed.success && matches.length === 0 && <p className="pp-note-warn">{text.otherNoMatch}</p>}
        {matches.length > 0 && (
          <>
            <p className="pp-muted">{text.otherMatches}</p>
            <ul className="pp-match-list">
              {matches.map((s) => (
                <li key={s.id}>
                  <button type="button" className="pp-btn pp-btn-secondary" onClick={() => onUse(s)}>
                    {text.otherUse(s.name)} · {text.minutesShort(s.duration_minutes)}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
};
