import { useEffect } from "react";
import { Link } from "react-router-dom";

export default function TermsPage() {
  useEffect(() => {
    document.title = "Terms of Service | Kramo Barber Edition";
  }, []);

  return (
    <>
      <div className="page-header">
        <div className="container container-narrow">
          <div className="breadcrumb">
            <Link to="/">Home</Link>
            <span>/</span>
            <span>Terms of Service</span>
          </div>
          <h1>Terms of Service</h1>
          <p>Conditions governing use of the Kramo Barber Edition platform by customers and participating barber shops.</p>
        </div>
      </div>

      <article className="container container-narrow legal-article">
        <p className="legal-meta">Last updated: December 29, 2026 &middot; Jurisdiction: Vadodara, Gujarat, India</p>

        <div className="alert alert-info" style={{ marginBottom: "24px" }}>
          <div>
            <strong>Pre-launch note:</strong> This document defines the terms for the Kramo Barber Edition platform. Before public launch, replace placeholder contact details below with your verified business domain and email.
          </div>
        </div>

        <h2>1. Scope of service</h2>
        <p>Kramo provides appointment booking and live queue management software for independent barber shops. Kramo is a scheduling platform and does not provide haircuts, grooming services, or employ the barbers listed on the platform.</p>

        <h2>2. Estimated waiting times</h2>
        <p>Waiting times shown on Kramo are calculated from active queue entries, listed service durations, and barbers marked on duty. All waiting times are provided strictly as estimates and are not guaranteed start times.</p>

        <h2>3. Approvals, appointments, grace period, and no-show policy</h2>
        <ul>
          <li>All customer-submitted appointment requests and walk-in queue requests enter as Pending Approval until accepted by the participating shop's admin.</li>
          <li>Customers may cancel or reschedule pending or confirmed appointments directly from their ticket page before the shop marks them absent.</li>
          <li>Each participating shop sets a configurable grace period (for example 10 or 15 minutes after the scheduled start time).</li>
          <li>If a customer does not check in within the grace period or is absent when called, the shop may mark the entry as a No-show or Cancelled and release the slot immediately.</li>
        </ul>

        <h2>4. Governing law</h2>
        <p>These terms are governed by the laws of India. Any dispute arising out of the use of Kramo will be subject to the competent courts in Vadodara, Gujarat, India.</p>

        <h2>5. Contact</h2>
        <p>
          <strong>Operator:</strong> Kramo (legal entity name to be added prior to public launch)<br />
          <strong>Location:</strong> Vadodara, Gujarat, India<br />
          <strong>Email:</strong> support@your-custom-domain.example (replace before launch)
        </p>
      </article>
    </>
  );
}
