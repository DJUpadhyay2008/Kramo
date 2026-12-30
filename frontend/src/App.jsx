import { Link, Route, Routes, useLocation } from "react-router-dom";
import { Layout } from "./components/Layout.jsx";
import HomePage from "./pages/HomePage.jsx";
import ShopsPage from "./pages/ShopsPage.jsx";
import ShopDetailPage from "./pages/ShopDetailPage.jsx";
import TicketPage from "./pages/TicketPage.jsx";
import AuthPage from "./pages/AuthPage.jsx";
import CustomerDashboardPage from "./pages/CustomerDashboardPage.jsx";
import BarberDashboardPage from "./pages/BarberDashboardPage.jsx";
import PrivacyPage from "./pages/PrivacyPage.jsx";
import TermsPage from "./pages/TermsPage.jsx";

function NotFoundPage() {
  const { pathname } = useLocation();
  return (
    <div className="container container-narrow" style={{ padding: "72px 24px" }}>
      <p className="eyebrow">404</p>
      <h1 style={{ margin: "0 0 10px", fontSize: "1.85rem" }}>Page not found</h1>
      <p style={{ color: "var(--ink-secondary)", margin: "0 0 24px" }}>
        No page exists at <code className="mono">{pathname}</code>.
      </p>
      <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
        <Link to="/" className="btn btn-primary">
          Return home
        </Link>
        <Link to="/shops" className="btn btn-secondary">
          Browse shops
        </Link>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/shops" element={<ShopsPage />} />
        <Route path="/shops/:slug" element={<ShopDetailPage />} />
        <Route path="/ticket" element={<TicketPage />} />
        <Route path="/ticket/:code" element={<TicketPage />} />
        <Route path="/login" element={<AuthPage initialTab="login" />} />
        <Route path="/register" element={<AuthPage initialTab="register" />} />
        <Route path="/dashboard" element={<CustomerDashboardPage />} />
        <Route path="/barber/login" element={<AuthPage initialTab="login" ownerHint />} />
        <Route path="/barber" element={<BarberDashboardPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Layout>
  );
}
