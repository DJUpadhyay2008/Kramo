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
            <Link to="/" className="brand" aria-label="Kramo home">
              <span className="brand-mark">K</span>
              <span className="brand-name">Kramo</span>
            </Link>

            <nav className="nav-links" aria-label="Primary navigation">
              <Link to="/" className={isActive("/") ? "active" : ""}>
                Home
              </Link>
              <Link to="/shops" className={isActive("/shops") ? "active" : ""}>
                Find a shop
              </Link>
              <Link to="/ticket" className={isActive("/ticket") ? "active" : ""}>
                My ticket
              </Link>
              <a href="/#how-it-works" onClick={handleHowItWorks}>
                How it works
              </a>
            </nav>

            <div className="header-actions">
              <Link to="/barber/login" className="btn btn-ghost btn-sm">
                For barbers
              </Link>
              <Link to="/shops" className="btn btn-primary btn-sm">
                Book now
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
              <Link to="/shops">Find a barber shop</Link>
              <Link to="/ticket">Track my ticket</Link>
              <a href="/#how-it-works" onClick={handleHowItWorks}>How it works</a>
              <Link to="/barber/login">Barber &amp; shop owner login</Link>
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
                  <span className="brand-name">Kramo</span>
                </Link>
                <p className="footer-brand-desc">
                  Less waiting. More certainty. Simple appointment booking and live queue tracking for barber shops in Vadodara.
                </p>
              </div>

              <div className="footer-col">
                <h4>Customers</h4>
                <ul>
                  <li>
                    <Link to="/shops">Browse barber shops</Link>
                  </li>
                  <li>
                    <Link to="/ticket">Track my ticket</Link>
                  </li>
                  <li>
                    <a href="/#how-it-works" onClick={handleHowItWorks}>How it works</a>
                  </li>
                </ul>
              </div>

              <div className="footer-col">
                <h4>For shops</h4>
                <ul>
                  <li>
                    <Link to="/barber/login">Barber sign in</Link>
                  </li>
                  <li>
                    <Link to="/barber">Shop dashboard</Link>
                  </li>
                </ul>
              </div>

              <div className="footer-col">
                <h4>Support</h4>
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
              <span>&copy; 2026 Kramo &middot; Vadodara, Gujarat</span>
              <span>Built for faster, stress-free haircuts</span>
            </div>
          </div>
        </footer>

        <nav className="mobile-bottom-nav" aria-label="Quick navigation">
          <Link to="/" className={`bottom-nav-item ${isActive("/") ? "active" : ""}`}>
            <Icon name="home" className="icon-sm" />
            <span>Home</span>
          </Link>
          <Link to="/shops" className={`bottom-nav-item ${isActive("/shops") ? "active" : ""}`}>
            <Icon name="scissors" className="icon-sm" />
            <span>Shops</span>
          </Link>
          <Link to="/ticket" className={`bottom-nav-item ${isActive("/ticket") ? "active" : ""}`}>
            <Icon name="ticket" className="icon-sm" />
            <span>Ticket</span>
          </Link>
          <Link to="/barber" className={`bottom-nav-item ${isActive("/barber") ? "active" : ""}`}>
            <Icon name="user" className="icon-sm" />
            <span>Barber</span>
          </Link>
        </nav>
      </div>
    </>
  );
}
