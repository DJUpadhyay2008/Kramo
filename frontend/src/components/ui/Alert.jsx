import { Icon } from "../Icon.jsx";

const ICON_MAP = {
  error: "alertCircle",
  warning: "alertCircle",
  success: "check",
  info: "info",
};

export function Alert({ variant = "info", className = "", style, children, ariaLive = "polite" }) {
  return (
    <div
      className={`alert alert-${variant} ${className}`.trim()}
      role={variant === "error" ? "alert" : "status"}
      aria-live={variant === "error" ? "assertive" : ariaLive}
      style={style}
    >
      <Icon name={ICON_MAP[variant] || "info"} className="icon-sm" />
      <div style={{ flex: 1, minWidth: 0 }}>{children}</div>
    </div>
  );
}
