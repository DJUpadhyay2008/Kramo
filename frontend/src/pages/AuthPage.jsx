import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiRequest, setStoredUser, setToken } from "../api.js";
import { useToast } from "../components/Toast.jsx";
import { Alert } from "../components/ui/Alert.jsx";
import { Button } from "../components/ui/Button.jsx";
import { Input } from "../components/ui/Input.jsx";

const DEMO_CUSTOMERS = [
  {
    label: "Customer A (Upcoming booking)",
    email: "aarav.demo@example.com",
    password: "demo-customer-123",
  },
  {
    label: "Customer B (Live queue)",
    email: "siddharth.demo@example.com",
    password: "demo-customer-123",
  },
  {
    label: "Customer C (Booking history)",
    email: "kabir.demo@example.com",
    password: "demo-customer-123",
  },
];

const DEMO_OWNERS = [
  { label: "Owner: Alkapuri Blade & Comb", email: "alkapuri.demo@example.com", password: "demo-barber-123" },
  { label: "Owner: Fatehgunj Grooming House", email: "fatehgunj.demo@example.com", password: "demo-barber-123" },
];

export default function AuthPage({ initialTab = "login", ownerHint = false }) {
  const navigate = useNavigate();
  const showToast = useToast();

  const [tab, setTab] = useState(initialTab); // login | register
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // Registration fields
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [regEmail, setRegEmail] = useState("");

  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [isDemoMode, setIsDemoMode] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    document.title = tab === "register" ? "Create Account | Kramo" : "Sign In | Kramo";
    apiRequest("/api/meta")
      .then((m) => setIsDemoMode(Boolean(m?.is_demo_mode)))
      .catch(() => {});

    apiRequest("/api/auth/me")
      .then((me) => {
        if (me?.user) {
          setStoredUser(me.user);
          if (me.user.role === "customer") {
            navigate("/dashboard", { replace: true });
          } else if (me.user.role === "owner" || me.user.role === "barber") {
            navigate("/barber", { replace: true });
          }
        }
      })
      .catch(() => {});
  }, [tab, navigate]);

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (!identifier.trim() || !password) {
      setError("Please enter your email or phone number and password.");
      return;
    }
    setSubmitting(true);
    try {
      const resp = await apiRequest("/api/auth/login", {
        method: "POST",
        body: { email: identifier.trim(), password },
      });
      setToken(resp.access_token);
      setStoredUser(resp.user);
      showToast(`Welcome back, ${resp.user.full_name}`);
      if (resp.user.role === "customer") {
        navigate("/dashboard");
      } else {
        navigate("/barber");
      }
    } catch (err) {
      setError(err.message);
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (!fullName.trim() || !phone.trim() || !password) {
      setError("Please enter your name, phone number, and a password.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    setSubmitting(true);
    try {
      const resp = await apiRequest("/api/auth/register", {
        method: "POST",
        body: {
          full_name: fullName.trim(),
          phone: phone.trim(),
          email: regEmail.trim() || null,
          password,
        },
      });
      setToken(resp.access_token);
      setStoredUser(resp.user);
      showToast(`Account created! Welcome, ${resp.user.full_name}`);
      navigate("/dashboard");
    } catch (err) {
      setError(err.message);
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-wrap">
      <div className="panel">
        <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "10px" }}>
          <span className="brand-mark">K</span>
          <span style={{ fontWeight: 700, fontSize: "1.05rem" }}>Kramo</span>
          {ownerHint && <span className="badge">Shop Portal</span>}
        </div>

        <h1 style={{ margin: "0 0 6px", fontSize: "1.45rem", letterSpacing: "-0.02em" }}>
          {tab === "register"
            ? "Create your customer account"
            : ownerHint
              ? "Shop owner sign in"
              : "Sign in to Kramo"}
        </h1>
        <p style={{ margin: "0 0 18px", fontSize: "0.9rem", color: "var(--ink-secondary)" }}>
          {tab === "register"
            ? "Track bookings, view live wait times, and book in two taps."
            : ownerHint
              ? "Sign in to manage your shop's queue, bookings, and services."
              : "Customers and shop owners sign in here — we'll take you to your dashboard."}
        </p>

        <div className="tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "login"}
            className={`tab-btn ${tab === "login" ? "active" : ""}`}
            onClick={() => {
              setTab("login");
              setError("");
            }}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "register"}
            className={`tab-btn ${tab === "register" ? "active" : ""}`}
            onClick={() => {
              setTab("register");
              setError("");
            }}
          >
            Create Customer Account
          </button>
        </div>

        {error && (
          <Alert variant="error" style={{ marginBottom: "14px" }}>
            {error}
          </Alert>
        )}

        {tab === "login" ? (
          <form onSubmit={handleLoginSubmit} noValidate>
            <Input
              id="auth-identifier"
              label={ownerHint ? "Owner email" : "Email or phone number"}
              type="text"
              autoComplete="username"
              required
              placeholder={ownerHint ? "owner@yourshop.com" : "you@example.com or +91 98250 12345"}
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
            />

            <div className="form-group">
              <label className="form-label" htmlFor="auth-password">Password</label>
              <div className="password-field-wrap">
                <input
                  id="auth-password"
                  className="input"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  placeholder="Enter password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="password-toggle-btn"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </div>

            <Button type="submit" variant="primary" size="lg" full disabled={submitting}>
              {submitting ? "Signing in..." : "Sign In"}
            </Button>
          </form>
        ) : (
          <form onSubmit={handleRegisterSubmit} noValidate>
            <Input
              id="reg-name"
              label="Full name"
              type="text"
              autoComplete="name"
              required
              placeholder="e.g. Aarav Patel"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
            <Input
              id="reg-phone"
              label="Phone number"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              required
              placeholder="+91 98250 12345"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
            <Input
              id="reg-email"
              label="Email (optional)"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={regEmail}
              onChange={(e) => setRegEmail(e.target.value)}
            />
            <div className="form-group">
              <label className="form-label" htmlFor="reg-password">Password (min 8 characters)</label>
              <div className="password-field-wrap">
                <input
                  id="reg-password"
                  className="input"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  minLength={8}
                  required
                  placeholder="Create a password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="password-toggle-btn"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </div>

            <Button type="submit" variant="primary" size="lg" full disabled={submitting}>
              {submitting ? "Creating account..." : "Create Account"}
            </Button>
          </form>
        )}

        {isDemoMode && tab === "login" && (
          <details className="demo-creds-box">
            <summary>Demo accounts (local / demo testing only)</summary>
            <div style={{ marginTop: "10px", fontWeight: 600, color: "var(--ink)" }}>Customers</div>
            {DEMO_CUSTOMERS.map((acc) => (
              <div className="demo-cred-row" key={acc.email}>
                <div>
                  <div style={{ fontWeight: 600 }}>{acc.label}</div>
                  <div className="mono" style={{ fontSize: "0.75rem", color: "var(--ink-muted)" }}>
                    {acc.email}
                  </div>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setIdentifier(acc.email);
                    setPassword(acc.password);
                  }}
                >
                  Fill
                </Button>
              </div>
            ))}
            <div style={{ marginTop: "12px", fontWeight: 600, color: "var(--ink)" }}>Shop Owners</div>
            {DEMO_OWNERS.map((acc) => (
              <div className="demo-cred-row" key={acc.email}>
                <div>
                  <div style={{ fontWeight: 600 }}>{acc.label}</div>
                  <div className="mono" style={{ fontSize: "0.75rem", color: "var(--ink-muted)" }}>
                    {acc.email}
                  </div>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setIdentifier(acc.email);
                    setPassword(acc.password);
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
