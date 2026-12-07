import { useEffect, useId, useRef } from 'react';

export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  onConfirm,
  onCancel,
}) {
  const dialogRef = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className="apple-dialog"
      aria-labelledby={titleId}
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
        onCancel?.();
      }}
    >
      <div className="apple-dialog-body">
        <h2 id={titleId} className="apple-dialog-title">
          {title}
        </h2>
        <p className="apple-dialog-text">{message}</p>
        <div className="apple-dialog-actions">
          <button
            type="button"
            className="apple-btn apple-btn-ghost"
            autoFocus
            onClick={() => {
              dialogRef.current?.close();
              onCancel?.();
            }}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`apple-btn ${destructive ? 'apple-btn-danger' : 'apple-btn-primary'}`}
            onClick={() => {
              dialogRef.current?.close();
              onConfirm?.();
            }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
