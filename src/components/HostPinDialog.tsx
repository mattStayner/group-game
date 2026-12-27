import { useEffect, useRef, useState, type FormEvent } from "react";
import { PIN_LENGTH, cleanPin, isCompletePin } from "../lib/hostPin";

export type HostPinMode = "setup" | "unlock" | "confirm" | "change";

type HostPinDialogProps = {
  open: boolean;
  mode: HostPinMode;
  title: string;
  detail?: string;
  busy?: boolean;
  error?: string | null;
  onCancel?: () => void;
  onSubmit: (pins: { pin: string; nextPin?: string }) => void;
};

export function HostPinDialog({
  open,
  mode,
  title,
  detail,
  busy = false,
  error,
  onCancel,
  onSubmit,
}: HostPinDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pinRef = useRef<HTMLInputElement>(null);
  const [pin, setPin] = useState("");
  const [nextPin, setNextPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const needsNewPin = mode === "setup" || mode === "change";
  const needsCurrentPin = mode !== "setup";

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      setPin("");
      setNextPin("");
      setConfirmPin("");
      setLocalError(null);
      if (!dialog.open) dialog.showModal();
      window.setTimeout(() => pinRef.current?.focus(), 0);
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, mode]);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (needsCurrentPin && !isCompletePin(pin)) {
      setLocalError("Enter the 4-digit PIN.");
      return;
    }
    if (needsNewPin) {
      const created = mode === "setup" ? pin : nextPin;
      if (!isCompletePin(created)) {
        setLocalError("Use a 4-digit PIN.");
        return;
      }
      if (created !== confirmPin) {
        setLocalError("Those PINs do not match.");
        return;
      }
      setLocalError(null);
      onSubmit(mode === "setup" ? { pin: created } : { pin, nextPin: created });
      return;
    }
    setLocalError(null);
    onSubmit({ pin });
  }

  const shownError = localError || error;

  return (
    <dialog
      ref={dialogRef}
      className="name-dialog pin-dialog"
      aria-labelledby="host-pin-title"
      onCancel={(event) => {
        if (!onCancel) {
          event.preventDefault();
          return;
        }
        onCancel();
      }}
    >
      <form onSubmit={handleSubmit}>
        <h2 id="host-pin-title">{title}</h2>
        {detail ? <p className="muted">{detail}</p> : null}

        {needsCurrentPin ? (
          <>
            <label htmlFor="host-pin">{mode === "change" ? "Current PIN" : "Host PIN"}</label>
            <input
              ref={pinRef}
              id="host-pin"
              data-testid="host-pin"
              value={pin}
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={PIN_LENGTH}
              onChange={(event) => setPin(cleanPin(event.target.value))}
            />
          </>
        ) : (
          <>
            <label htmlFor="host-pin">New PIN</label>
            <input
              ref={pinRef}
              id="host-pin"
              data-testid="host-pin"
              value={pin}
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={PIN_LENGTH}
              onChange={(event) => setPin(cleanPin(event.target.value))}
            />
          </>
        )}

        {mode === "change" ? (
          <>
            <label htmlFor="host-pin-next">New PIN</label>
            <input
              id="host-pin-next"
              data-testid="host-pin-next"
              value={nextPin}
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={PIN_LENGTH}
              onChange={(event) => setNextPin(cleanPin(event.target.value))}
            />
          </>
        ) : null}

        {needsNewPin ? (
          <>
            <label htmlFor="host-pin-confirm">Confirm PIN</label>
            <input
              id="host-pin-confirm"
              data-testid="host-pin-confirm"
              value={confirmPin}
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={PIN_LENGTH}
              onChange={(event) => setConfirmPin(cleanPin(event.target.value))}
            />
          </>
        ) : null}

        {shownError ? (
          <p className="banner" role="alert">
            {shownError}
          </p>
        ) : null}

        <div className="dialog-actions">
          <button type="submit" data-testid="host-pin-submit" disabled={busy}>
            {mode === "setup" ? "Save PIN" : mode === "change" ? "Change PIN" : "Continue"}
          </button>
          {onCancel ? (
            <button type="button" className="secondary" data-testid="host-pin-cancel" onClick={onCancel}>
              Cancel
            </button>
          ) : null}
        </div>
      </form>
    </dialog>
  );
}
