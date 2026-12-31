import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiRequest, setToken, setStoredUser } from "../api.js";
import { useToast } from "../components/Toast.jsx";
import { Alert } from "../components/ui/Alert.jsx";
import { Button } from "../components/ui/Button.jsx";
import { Input } from "../components/ui/Input.jsx";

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
  const [isDemoMode, setIsDemoMode] = useState(false);

  useEffect(() => {
    document.title = "Shop Owner Sign In | Kramo";
    apiRequest("/api/meta")
      .then((m) => setIsDemoMode(Boolean(m?.is_demo_mode)))
      .catch(() => {});
    apiRequest("/api/auth/me")
      .then((me) => {
        if (me?.user && (me.user.role === "owner" || me.user.role === "barber")) {
          setStoredUser(me.user);
          navigate("/barber", { replace: true });
        }
      })
      .catch(() => {});
  }, [navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (!email.trim() || !password) {
      setError("Please enter both your email and password.");
      return;
    }
    setSubmitting(true);
    try {
      const resp = await apiRequest("/api/auth/login", {
        method: "POST",
        body: { email: email.trim(), password },
      });
      setToken(resp.access_token);
      setStoredUser(resp.user);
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
        <p className="eyebrow" style={{ marginBottom: "8px" }}>Shop Portal</p>
        <h1 style={{ margin: "0 0 8px", fontSize: "1.5rem", letterSpacing: "-0.02em" }}>
          Sign in to your shop
        </h1>
        <p style={{ margin: "0 0 20px", fontSize: "0.92rem", color: "var(--ink-secondary)" }}>
          Manage your walk-in queue, bookings, services, and shop hours.
        </p>

        {error && (
          <Alert variant="error" style={{ marginBottom: "14px" }}>
            {error}
          </Alert>
        )}

        <form onSubmit={handleSubmit} noValidate>
          <Input
            id="login-email"
            label="Email address"
            type="email"
            inputMode="email"
            autoComplete="username"
            required
            placeholder="owner@yourshop.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Input
            id="login-password"
            label="Password"
            type="password"
            autoComplete="current-password"
            required
            placeholder="Enter password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Button type="submit" variant="primary" size="lg" full disabled={submitting}>
            {submitting ? "Signing in..." : "Sign In"}
          </Button>
        </form>

        {isDemoMode && (
          <details className="demo-creds-box">
            <summary>Demo accounts (for testing)</summary>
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
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setEmail(acc.email);
                    setPassword("demo-barber-123");
                  }}
                >
                  Fill
                </Button>
              </div>
            ))}
          </details>
        )}
      </div>
    </div>
  );
}
