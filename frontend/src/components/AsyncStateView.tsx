import React from "react";

export type AsyncStatus = "idle" | "loading" | "success" | "empty" | "error";

interface AsyncStateViewProps {
  status: AsyncStatus;
  loadingMessage: string;
  emptyMessage: string;
  errorMessage: string | null;
  retryLabel: string;
  onRetry?: () => void;
  children: React.ReactNode;
}

/**
 * Chapter 4 Strand 1 & Strand 3:
 * Switchboard handling Loading, Loaded, Empty (not an error!), and Error + Retry.
 * Wraps dynamic messages in aria-live="polite" for screen-reader announcements.
 */
export const AsyncStateView: React.FC<AsyncStateViewProps> = ({
  status,
  loadingMessage,
  emptyMessage,
  errorMessage,
  retryLabel,
  onRetry,
  children,
}) => {
  return (
    <div>
      <div aria-live="polite" className="live-region">
        {status === "loading" && (
          <div className="state-box state-loading" role="status">
            <span className="spinner" aria-hidden="true" />
            <p>{loadingMessage}</p>
          </div>
        )}

        {status === "empty" && (
          <div className="state-box state-empty">
            <p>{emptyMessage}</p>
          </div>
        )}

        {status === "error" && (
          <div className="state-box state-error" role="alert">
            <p>{errorMessage || "An unexpected error occurred."}</p>
            {onRetry && (
              <button type="button" className="btn btn-secondary" onClick={onRetry}>
                {retryLabel}
              </button>
            )}
          </div>
        )}
      </div>

      {status === "success" && children}
    </div>
  );
};
