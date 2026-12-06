import { useEffect, useRef, useState } from 'react';

export default function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  tone = 'primary',
  withReason = false,
  reasonLabel = 'Reason',
  defaultReason = '',
  minReasonLength = 0,
  onConfirm,
  onCancel,
}) {
  const dialogRef = useRef(null);
  const [reason, setReason] = useState(defaultReason);

  useEffect(() => {
    setReason(defaultReason);
  }, [defaultReason, open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  if (!open) return null;

  function handleSubmit(event) {
    event.preventDefault();
    onConfirm(withReason ? reason.trim() : true);
  }

  return (
    <dialog
      ref={dialogRef}
      className="sa-dialog"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
    >
      <form className="sa-form" onSubmit={handleSubmit}>
        <h3 style={{ margin: 0, fontSize: 18 }}>{title}</h3>
        {description && <p className="sa-muted" style={{ margin: 0 }}>{description}</p>}

        {withReason && (
          <div className="sa-field">
            <label htmlFor="confirm-reason">{reasonLabel}</label>
            <input
              id="confirm-reason"
              required={minReasonLength > 0}
              minLength={minReasonLength || undefined}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
        )}

        <div className="sa-actions" style={{ justifyContent: 'flex-end', marginTop: 6 }}>
          <button type="button" className="sa-btn" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="submit"
            className={`sa-btn ${tone === 'danger' ? 'danger' : 'primary'}`}
          >
            {confirmLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}
