export function Select({
  id,
  label,
  hint,
  className = "",
  children,
  ...props
}) {
  return (
    <div className="form-group">
      {label && (
        <label className="form-label" htmlFor={id}>
          {label}
        </label>
      )}
      <select id={id} className={`select ${className}`.trim()} {...props}>
        {children}
      </select>
      {hint && <span className="form-hint">{hint}</span>}
    </div>
  );
}
