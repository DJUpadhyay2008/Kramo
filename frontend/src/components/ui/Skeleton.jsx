export function Skeleton({ width = "100%", height = "16px", radius = "var(--radius-sm)", style }) {
  return (
    <span
      className="skeleton"
      aria-hidden="true"
      style={{ width, height, borderRadius: radius, ...style }}
    />
  );
}

export function ShopCardSkeleton() {
  return (
    <div className="shop-row-card" aria-hidden="true">
      <div>
        <Skeleton width="55%" height="22px" style={{ marginBottom: "8px" }} />
        <Skeleton width="80%" height="14px" style={{ marginBottom: "10px" }} />
        <Skeleton width="45%" height="14px" />
      </div>
      <div className="shop-stats-inline">
        <div>
          <Skeleton width="48px" height="12px" style={{ marginBottom: "6px" }} />
          <Skeleton width="32px" height="20px" />
        </div>
        <div>
          <Skeleton width="56px" height="12px" style={{ marginBottom: "6px" }} />
          <Skeleton width="32px" height="20px" />
        </div>
        <div>
          <Skeleton width="52px" height="12px" style={{ marginBottom: "6px" }} />
          <Skeleton width="64px" height="20px" />
        </div>
      </div>
      <div>
        <Skeleton width="148px" height="40px" radius="var(--radius-md)" />
      </div>
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="container" style={{ padding: "28px 24px" }} aria-busy="true" aria-label="Loading dashboard">
      <Skeleton width="240px" height="28px" style={{ marginBottom: "20px" }} />
      <div className="dash-stat-strip" style={{ marginBottom: "20px" }}>
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="dash-stat-cell">
            <Skeleton width="70px" height="12px" style={{ marginBottom: "8px" }} />
            <Skeleton width="40px" height="24px" />
          </div>
        ))}
      </div>
      <div className="panel">
        <Skeleton width="180px" height="20px" style={{ marginBottom: "16px" }} />
        <Skeleton width="100%" height="44px" style={{ marginBottom: "10px" }} />
        <Skeleton width="100%" height="44px" style={{ marginBottom: "10px" }} />
        <Skeleton width="100%" height="44px" />
      </div>
    </div>
  );
}
