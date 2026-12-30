export function Button({
  variant = "primary",
  size = "md",
  full = false,
  className = "",
  type = "button",
  children,
  ...props
}) {
  const sizeClass = size === "sm" ? "btn-sm" : size === "lg" ? "btn-lg" : "";
  const fullClass = full ? "btn-full" : "";
  return (
    <button
      type={type}
      className={`btn btn-${variant} ${sizeClass} ${fullClass} ${className}`.trim()}
      {...props}
    >
      {children}
    </button>
  );
}
