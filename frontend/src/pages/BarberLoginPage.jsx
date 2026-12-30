import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiRequest, setToken } from "../api.js";
import { Icon } from "../components/Icon.jsx";
import { useToast } from "../components/Toast.jsx";

const DEMO_ACCOUNTS = [
  { shop: "Alkapuri Blade & Comb", email: "alkapuri.demo@example.com" },
  { shop: "Fatehgunj Grooming House", email: "fatehgunj.demo@example.com" },
  { shop: "Gotri Chair & Razor", email: "gotri.demo@example.com" },
];

export default function BarberLoginPage() {
  const navigate = useNavigate();
  const showToast = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    document.title = "Barber Sign In | Kramo";
    apiRequest("/api/auth/me")
      .then((me) => {
        if (me?.user && (me.user.role === "owner" || me.user.role === "barber")) {
          navigate("/barber", { replace: true });
        }
      })
      .catch(() => {});
  }, [navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const resp = await apiRequest("/api/auth/login", {
        method: "POST",
        body: { email, password },
      });
      setToken(resp.access_token);
      showToast(`Signed in as ${resp.user.full_name}`);
      navigate("/barber");
    } catch (err) {
      setError(err.message);
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-wrap">
      <div className="panel">
        <div className="step-icon-box" style={{ marginBottom: "14px" }}>
          <Icon name="scissors" />
        </div>
        <h1 style={{ margin: "0 0 8px", fontSize: "1.55rem", letterSpacing: "-0.025em" }}>
          Barber &amp; shop owner sign in
        </h1>
        <p style={{ margin: "0 0 22px", fontSize: "0.92rem", color: "var(--ink-secondary)" }}>
          Manage today's queue, bookings, services, and opening hours from one dashboard.
        </p>

        {error && (
          <div className="alert alert-error" style={{ marginBottom: "14px" }}>
            <Icon name="alertCircle" className="icon-sm" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate>
          <div className="form-group">
            <label className="form-label" htmlFor="login-email">Email address</label>
            <input
              type="email"
              id="login-email"
              className="input"
              autoComplete="username"
              required
              placeholder="you@yourshop.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="login-password">Password</label>
            <input
              type="password"
              id="login-password"
              className="input"
              autoComplete="current-password"
              required
              placeholder="Enter password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-primary btn-full btn-lg" disabled={submitting}>
            {submitting ? "Signing in..." : "Sign in"}
          </button>
        </form>

        <details className="demo-creds-box">
          <summary>Demo accounts (testing only)</summary>
          <p className="form-hint" style={{ margin: "8px 0 10px" }}>
            Password: <code className="mono" style={{ color: "var(--ink)", fontWeight: 600 }}>demo-barber-123</code>
          </p>
          {DEMO_ACCOUNTS.map((acc) => (
            <div className="demo-cred-row" key={acc.email}>
              <div>
                <div style={{ fontWeight: 600 }}>{acc.shop}</div>
                <div className="mono" style={{ fontSize: "0.75rem", color: "var(--ink-muted)" }}>
                  {acc.email}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setEmail(acc.email);
                  setPassword("demo-barber-123");
                }}
              >
                Use
              </button>
            </div>
          ))}
        </details>
      </div>
    </div>
  );
}
