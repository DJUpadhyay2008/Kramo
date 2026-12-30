export function Modal({ title, onClose, children }) {
  return (
    <div
      className="modal-backdrop"
      id="active-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target.id === "active-modal-backdrop") onClose();
      }}
    >
      <div className="modal-box">
        <div className="modal-header">
          <h3>{title}</h3>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onClose}
            aria-label="Close modal"
          >
            Close
          </button>
        </div>
        <div>{children}</div>
      </div>
    </div>
  );
}
