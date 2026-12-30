import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Icon } from "./Icon.jsx";

export function Layout({ children }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const currentPath = location.pathname;
  const isActive = (prefix) => {
    if (prefix === "/") return currentPath === "/";
    return currentPath === prefix || currentPath.startsWith(`${prefix}/`);
  };

  useEffect(() => {
    setMobileOpen(false);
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
            <Link to="/" className="brand" aria-label="Kramo Barber Edition home">
              <span className="brand-mark">K</span>
              <span>Kramo</span>
              <span className="brand-edition">Barber Edition</span>
            </Link>

            <nav className="nav-links" aria-label="Primary navigation">
              <Link to="/shops" className={isActive("/shops") ? "active" : ""}>
                Shops
              </Link>
              <Link to="/ticket" className={isActive("/ticket") ? "active" : ""}>
                Track ticket
              </Link>
              <a href="/#how-it-works" onClick={handleHowItWorks}>
                How it works
              </a>
              <Link to="/barber" className={isActive("/barber") ? "active" : ""}>
                For barbers
              </Link>
            </nav>

            <div className="header-actions">
              <Link to="/barber/login" className="btn btn-secondary btn-sm">
                Barber sign in
              </Link>
              <Link to="/shops" className="btn btn-primary btn-sm">
                Book or join queue
              </Link>
            </div>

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
            <div className="mobile-nav-list">
              <Link to="/shops">Browse shops</Link>
              <Link to="/ticket">Track ticket</Link>
              <Link to="/barber/login">Barber sign in</Link>
              <Link to="/privacy">Privacy Policy</Link>
              <Link to="/terms">Terms of Service</Link>
            </div>
            <Link to="/shops" className="btn btn-primary btn-full">
              Book or join queue
            </Link>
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
                  Less waiting. More certainty. Appointment and live queue management built for barber shops in Vadodara, Gujarat.
                </p>
              </div>

              <div className="footer-col">
                <h4>Customer</h4>
                <ul>
                  <li>
                    <Link to="/shops">Browse barber shops</Link>
                  </li>
                  <li>
                    <Link to="/ticket">Track a ticket</Link>
                  </li>
                  <li>
                    <Link to="/shops/alkapuri-blade">Sample shop demo</Link>
                  </li>
                </ul>
              </div>

              <div className="footer-col">
                <h4>Shops</h4>
                <ul>
                  <li>
                    <Link to="/barber/login">Barber sign in</Link>
                  </li>
                  <li>
                    <Link to="/barber">Owner dashboard</Link>
                  </li>
                </ul>
              </div>

              <div className="footer-col">
                <h4>Legal</h4>
                <ul>
                  <li>
                    <Link to="/privacy">Privacy Policy</Link>
                  </li>
                  <li>
                    <Link to="/terms">Terms of Service</Link>
                  </li>
                </ul>
              </div>
            </div>

            <div className="footer-bottom">
              <span>&copy; 2026 Kramo &middot; Vadodara, Gujarat, India</span>
              <span>React + Vite PWA &middot; Connect custom domain before public launch</span>
            </div>
          </div>
        </footer>
      </div>
    </>
  );
}
