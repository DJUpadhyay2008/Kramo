import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { getStoredUser, getToken, setStoredUser, setToken, apiRequest } from "../api.js";
import { Icon } from "./Icon.jsx";
import { PWAInstallPrompt } from "./PWAInstallPrompt.jsx";

export function Layout({ children }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [user, setUser] = useState(() => (getToken() ? getStoredUser() : null));

  const currentPath = location.pathname;
  const isBarberRoute = currentPath === "/barber" || currentPath.startsWith("/barber/");
  const isCustomerSignedIn = Boolean(user && user.role === "customer");
  const isOwnerSignedIn = Boolean(user && (user.role === "owner" || user.role === "barber"));

  const isActive = (prefix) => {
    if (prefix === "/") return currentPath === "/";
    return currentPath === prefix || currentPath.startsWith(`${prefix}/`);
  };

  useEffect(() => {
    const sync = () => setUser(getToken() ? getStoredUser() : null);
    if (getToken() && !getStoredUser()) {
      apiRequest("/api/auth/me")
        .then((me) => {
          if (me?.user) {
            setStoredUser(me.user);
            setUser(me.user);
          }
        })
        .catch((err) => {
          if (err.status === 401) {
            setToken("");
            setUser(null);
          }
        });
    }
    window.addEventListener("kramo-auth-change", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("kramo-auth-change", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  useEffect(() => {
    setMobileOpen(false);
    setUser(getToken() ? getStoredUser() : null);
    window.scrollTo(0, 0);
  }, [currentPath]);

  const handleHowItWorks = (e) => {
    e.preventDefault();
    setMobileOpen(false);
    if (currentPath !== "/") {
      navigate("/");
      window.setTimeout(() => {
        document.getElementById("how-it-works")?.scrollIntoView({ behavior: "smooth" });
      }, 120);
    } else {
      document.getElementById("how-it-works")?.scrollIntoView({ behavior: "smooth" });
    }
  };

  return (
    <>
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <div id="app-shell">
        <header id="site-header" className="site-header">
          <div className="container header-inner">
            <Link to={isBarberRoute ? "/barber" : "/"} className="brand" aria-label="Kramo home">
              <span className="brand-mark">K</span>
              <span>Kramo</span>
              {isBarberRoute && <span className="brand-tag">Shop Portal</span>}
            </Link>

            {isBarberRoute ? (
              <>
                <nav className="nav-links" aria-label="Shop portal navigation">
                  <Link to="/barber" className={currentPath === "/barber" ? "active" : ""}>
                    Dashboard
                  </Link>
                  <Link to="/shops">Customer View</Link>
                </nav>
                <div className="header-actions">
                  <Link to="/" className="btn btn-ghost btn-sm">
                    Public Site
                  </Link>
                </div>
              </>
            ) : (
              <>
                <nav className="nav-links" aria-label="Primary navigation">
                  <Link to="/" className={isActive("/") ? "active" : ""}>
                    Home
                  </Link>
                  <Link to="/shops" className={isActive("/shops") ? "active" : ""}>
                    Find Shops
                  </Link>
                  {isCustomerSignedIn ? (
                    <>
                      <Link to="/dashboard" className={currentPath === "/dashboard" ? "active" : ""}>
                        My Bookings
                      </Link>
                      <a href="/dashboard#profile" onClick={(e) => {
                        e.preventDefault();
                        navigate("/dashboard");
                        window.setTimeout(() => document.getElementById("customer-profile")?.scrollIntoView({ behavior: "smooth" }), 120);
                      }}>
                        My Account
                      </a>
                    </>
                  ) : (
                    <>
                      <Link to="/ticket" className={isActive("/ticket") ? "active" : ""}>
                        Track Ticket
                      </Link>
                      <Link to="/login" className={isActive("/login") || isActive("/register") ? "active" : ""}>
                        Sign In
                      </Link>
                    </>
                  )}
                </nav>
                <div className="header-actions">
                  {isCustomerSignedIn ? (
                    <Link to="/dashboard" className="btn btn-secondary btn-sm">
                      {user.full_name.split(" ")[0]}'s Dashboard
                    </Link>
                  ) : isOwnerSignedIn ? (
                    <Link to="/barber" className="btn btn-secondary btn-sm">
                      Shop Dashboard
                    </Link>
                  ) : (
                    <Link to="/login" className="btn btn-ghost btn-sm">
                      Sign In
                    </Link>
                  )}
                  <Link to="/shops" className="btn btn-primary btn-sm">
                    Book or Join Queue
                  </Link>
                </div>
              </>
            )}

            <button
              type="button"
              className="mobile-menu-btn"
              aria-expanded={mobileOpen}
              aria-label="Toggle navigation menu"
              onClick={() => setMobileOpen((prev) => !prev)}
            >
              <Icon name={mobileOpen ? "x" : "menu"} />
            </button>
          </div>

          <div className={`mobile-nav-panel ${mobileOpen ? "open" : ""}`}>
            {isBarberRoute ? (
              <div className="mobile-nav-list">
                <Link to="/barber">Shop Dashboard</Link>
                <Link to="/shops">Customer Shop List</Link>
                <Link to="/">Kramo Home</Link>
              </div>
            ) : (
              <>
                <div className="mobile-nav-list">
                  <Link to="/">Home</Link>
                  <Link to="/shops">Find a Barbershop</Link>
                  {isCustomerSignedIn && <Link to="/dashboard">My Dashboard</Link>}
                  <Link to="/ticket">Track My Ticket</Link>
                  {!isCustomerSignedIn && !isOwnerSignedIn && (
                    <>
                      <Link to="/login">Sign In</Link>
                      <Link to="/register">Create Account</Link>
                      <Link to="/barber/login">Shop Owner Sign In</Link>
                    </>
                  )}
                  {isOwnerSignedIn && <Link to="/barber">Shop Owner Dashboard</Link>}
                </div>
                <Link to="/shops" className="btn btn-primary btn-full">
                  Book or Join Queue
                </Link>
              </>
            )}
          </div>
        </header>

        <main id="main-content" className="main-content" tabIndex={-1}>
          {children}
        </main>

        <footer id="site-footer" className="site-footer">
          <div className="container">
            <div className="footer-grid">
              <div>
                <Link to="/" className="brand">
                  <span className="brand-mark">K</span>
                  <span>Kramo</span>
                </Link>
                <p className="footer-brand-desc">
                  Less waiting. More certainty. Simple appointment booking and live queue tracking for barbershops in Vadodara.
                </p>
              </div>

              <div className="footer-col">
                <h4>Customers</h4>
                <ul>
                  <li><Link to="/shops">Find a barbershop</Link></li>
                  <li><Link to="/ticket">Track my ticket</Link></li>
                  <li><Link to="/login">Customer sign in</Link></li>
                  <li><Link to="/register">Create account</Link></li>
                </ul>
              </div>

              <div className="footer-col">
                <h4>For Shops</h4>
                <ul>
                  <li><Link to="/barber/login">Owner sign in</Link></li>
                  <li><Link to="/barber">Shop dashboard</Link></li>
                </ul>
              </div>

              <div className="footer-col">
                <h4>Legal</h4>
                <ul>
                  <li><Link to="/privacy">Privacy Policy</Link></li>
                  <li><Link to="/terms">Terms of Service</Link></li>
                </ul>
              </div>
            </div>

            <div className="footer-bottom">
              <span>&copy; 2026 Kramo &middot; Vadodara, Gujarat</span>
              <span>Appointment &amp; walk-in queue platform</span>
            </div>
          </div>
        </footer>

        {!isBarberRoute && <PWAInstallPrompt />}

        {!isBarberRoute && (
          <nav className="mobile-bottom-nav" aria-label="Customer quick navigation">
            <Link to="/" className={`bottom-nav-item ${isActive("/") ? "active" : ""}`}>
              <Icon name="home" className="icon-sm" />
              <span>Home</span>
            </Link>
            <Link to="/shops" className={`bottom-nav-item ${isActive("/shops") ? "active" : ""}`}>
              <Icon name="scissors" className="icon-sm" />
              <span>Find Shops</span>
            </Link>
            <Link
              to={isCustomerSignedIn ? "/dashboard" : isOwnerSignedIn ? "/barber" : "/login"}
              className={`bottom-nav-item ${isActive("/dashboard") || isActive("/login") || isActive("/register") ? "active" : ""}`}
            >
              <Icon name="user" className="icon-sm" />
              <span>{isCustomerSignedIn ? "My Bookings" : isOwnerSignedIn ? "Shop" : "Sign In"}</span>
            </Link>
            <Link to="/ticket" className={`bottom-nav-item ${isActive("/ticket") ? "active" : ""}`}>
              <Icon name="ticket" className="icon-sm" />
              <span>Track Ticket</span>
            </Link>
          </nav>
        )}
      </div>
    </>
  );
}
