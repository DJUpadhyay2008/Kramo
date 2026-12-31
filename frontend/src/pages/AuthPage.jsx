import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { apiRequest, setStoredUser, setToken } from "../api.js";
import { useToast } from "../components/Toast.jsx";
import { Alert } from "../components/ui/Alert.jsx";
import { Button } from "../components/ui/Button.jsx";
import { Input } from "../components/ui/Input.jsx";

export default function AuthPage({ initialTab = "login", ownerHint = false }) {
  const navigate = useNavigate();
  const showToast = useToast();

  // Owner portal (/barber/login) is strictly sign-in only (no customer registration tab)
  const [tab, setTab] = useState(ownerHint ? "login" : initialTab);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // Registration fields (customer only)
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [regEmail, setRegEmail] = useState("");

  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [demoLogin, setDemoLogin] = useState({ enabled: false, owners: [], customers: [] });

  useEffect(() => {
    setTab(ownerHint ? "login" : initialTab);
    setError("");
  }, [initialTab, ownerHint]);

  useEffect(() => {
    document.title = ownerHint
      ? "Shop Owner Sign In | Kramo"
      : tab === "register"
        ? "Create Customer Account | Kramo"
        : "Customer Sign In | Kramo";

    apiRequest("/api/meta")
      .then((m) => {
        if (m?.demo_login) {
          setDemoLogin({
            enabled: Boolean(m.demo_login.enabled),
            owners: Array.isArray(m.demo_login.owners) ? m.demo_login.owners : [],
            customers: Array.isArray(m.demo_login.customers) ? m.demo_login.customers : [],
          });
        }
      })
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
  }, [tab, ownerHint, navigate]);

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

  const demoList = ownerHint ? demoLogin.owners : demoLogin.customers;
  const showDemoSection = demoLogin.enabled && tab === "login" && demoList.length > 0;

  return (
    <div className="auth-wrap">
      <div className="panel">
        <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "10px" }}>
          <span className="brand-mark">K</span>
          <span style={{ fontWeight: 700, fontSize: "1.05rem" }}>Kramo</span>
          {ownerHint && <span className="badge">Shop Portal</span>}
        </div>

        <h1 style={{ margin: "0 0 6px", fontSize: "1.45rem", letterSpacing: "-0.02em" }}>
          {ownerHint
            ? "Shop owner sign in"
            : tab === "register"
              ? "Create your customer account"
              : "Customer sign in"}
        </h1>
        <p style={{ margin: "0 0 18px", fontSize: "0.9rem", color: "var(--ink-secondary)" }}>
          {ownerHint
            ? "Sign in with your shop credentials to manage your queue, bookings, and services."
            : tab === "register"
              ? "Book haircuts faster, track your live queue position, and view past visits."
              : "Sign in with your phone number or email to manage your bookings and live queue."}
        </p>

        {!ownerHint && (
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
              Create Account
            </button>
          </div>
        )}

        {error && (
          <Alert variant="error" style={{ marginBottom: "14px" }}>
            {error}
          </Alert>
        )}

        {tab === "login" || ownerHint ? (
          <form onSubmit={handleLoginSubmit} noValidate>
            <Input
              id="auth-identifier"
              label={ownerHint ? "Owner email" : "Phone number or email"}
              type="text"
              autoComplete="username"
              required
              placeholder={ownerHint ? "owner@yourshop.com" : "+91 98250 12345 or you@example.com"}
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

        {showDemoSection && (
          <div className="demo-creds-box" style={{ marginTop: "20px" }}>
            <div style={{ fontWeight: 700, fontSize: "0.86rem", color: "var(--ink)", marginBottom: "4px" }}>
              Explore Kramo with a demo account
            </div>
            <p className="form-hint" style={{ margin: "0 0 10px" }}>
              Fills credentials below so you can review and click <strong>Sign In</strong>.
            </p>
            {ownerHint
              ? demoLogin.owners.map((acc) => (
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
                      aria-label={`Try demo account with email ${acc.email}`}
                      onClick={() => {
                        setIdentifier(acc.email);
                        setPassword("demo-barber-123");
                        setError("");
                      }}
                    >
                      Try Demo Owner
                    </Button>
                  </div>
                ))
              : demoLogin.customers.map((acc) => (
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
                      aria-label={`Try demo account with email ${acc.email}`}
                      onClick={() => {
                        setIdentifier(acc.email);
                        setPassword("demo-customer-123");
                        setError("");
                      }}
                    >
                      Try Demo Customer
                    </Button>
                  </div>
                ))}
          </div>
        )}

        <div style={{ marginTop: "18px", paddingTop: "14px", borderTop: "1px solid var(--border)", fontSize: "0.86rem", color: "var(--ink-secondary)", textAlign: "center" }}>
          {ownerHint ? (
            <>
              Looking for customer login?{" "}
              <Link to="/login" style={{ color: "var(--accent)", fontWeight: 600 }}>
                Customer Sign In
              </Link>
            </>
          ) : (
            <>
              Are you a barbershop owner?{" "}
              <Link to="/barber/login" style={{ color: "var(--accent)", fontWeight: 600 }}>
                Shop Owner Sign In
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
