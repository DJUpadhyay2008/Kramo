export function Input({
  id,
  label,
  hint,
  error,
  className = "",
  ...props
}) {
  return (
    <div className="form-group">
      {label && (
        <label className="form-label" htmlFor={id}>
          {label}
        </label>
      )}
      <input
        id={id}
        className={`input ${className}`.trim()}
        aria-invalid={error ? "true" : undefined}
        {...props}
      />
      {error && <span className="form-error-text" role="alert">{error}</span>}
      {hint && !error && <span className="form-hint">{hint}</span>}
    </div>
  );
}
