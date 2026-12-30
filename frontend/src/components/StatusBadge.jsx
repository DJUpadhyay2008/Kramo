export function StatusBadge({ status }) {
  const s = String(status || "");
  const slug = s.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return (
    <span className={`badge badge-${slug}`}>
      <span className="dot" />
      {s}
    </span>
  );
}
