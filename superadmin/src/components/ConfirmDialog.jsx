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
  const previousFocusRef = useRef(null);
  const [reason, setReason] = useState(defaultReason);
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    setReason(defaultReason);
    setValidationError('');
  }, [defaultReason, open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      previousFocusRef.current = document.activeElement;
      if (!dialog.open) dialog.showModal();
    } else {
      if (dialog.open) dialog.close();
      if (previousFocusRef.current && typeof previousFocusRef.current.focus === 'function') {
        previousFocusRef.current.focus();
      }
      previousFocusRef.current = null;
    }
  }, [open]);

  if (!open) return null;

  function handleSubmit(event) {
    event.preventDefault();
    const trimmed = reason.trim();
    if (withReason && minReasonLength > 0 && trimmed.length < minReasonLength) {
      setValidationError(`Please enter at least ${minReasonLength} non-space characters.`);
      return;
    }
    onConfirm(withReason ? trimmed : true);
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

        {validationError && (
          <div className="sa-banner error" role="alert">
            {validationError}
          </div>
        )}

        {withReason && (
          <div className="sa-field">
            <label htmlFor="confirm-reason">{reasonLabel}</label>
            <input
              id="confirm-reason"
              autoFocus
              required={minReasonLength > 0}
              minLength={minReasonLength || undefined}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (validationError) setValidationError('');
              }}
            />
          </div>
        )}

        <div className="sa-actions" style={{ justifyContent: 'flex-end', marginTop: 6 }}>
          <button type="button" className="sa-btn" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="submit"
            autoFocus={!withReason}
            className={`sa-btn ${tone === 'danger' ? 'danger' : 'primary'}`}
          >
            {confirmLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}
