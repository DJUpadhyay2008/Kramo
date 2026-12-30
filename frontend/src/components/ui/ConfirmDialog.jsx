import { Dialog } from "./Dialog.jsx";
import { Button } from "./Button.jsx";

export function ConfirmDialog({
  title,
  message,
  confirmLabel = "Confirm",
  confirmVariant = "danger",
  busy = false,
  onConfirm,
  onClose,
}) {
  return (
    <Dialog title={title} onClose={onClose}>
      <p style={{ marginTop: 0, fontSize: "0.92rem", color: "var(--ink-secondary)" }}>
        {message}
      </p>
      <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end", marginTop: "18px" }}>
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button variant={confirmVariant} onClick={onConfirm} disabled={busy}>
          {busy ? "Please wait..." : confirmLabel}
        </Button>
      </div>
    </Dialog>
  );
}
