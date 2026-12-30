import { useEffect } from "react";
import { Link } from "react-router-dom";

export default function PrivacyPage() {
  useEffect(() => {
    document.title = "Privacy Policy | Kramo Barber Edition";
  }, []);

  return (
    <>
      <div className="page-header">
        <div className="container container-narrow">
          <div className="breadcrumb">
            <Link to="/">Home</Link>
            <span>/</span>
            <span>Privacy Policy</span>
          </div>
          <h1>Privacy Policy</h1>
          <p>How Kramo handles customer and barber shop information.</p>
        </div>
      </div>

      <article className="container container-narrow legal-article">
        <p className="legal-meta">Last updated: December 29, 2026 &middot; Jurisdiction: Vadodara, Gujarat, India</p>

        <div className="alert alert-info" style={{ marginBottom: "24px" }}>
          <div>
            <strong>Pre-launch note:</strong> This policy reflects the current Kramo Barber Edition build. Before connecting a public custom domain and accepting live customer traffic, replace the operator legal entity name and privacy contact email listed at the bottom of this page.
          </div>
        </div>

        <h2>1. Information we collect</h2>
        <p>When you use Kramo to book an appointment or join a barber shop queue, we collect only the details needed to manage that booking or ticket:</p>
        <ul>
          <li>Your name, phone number, and optional email address for booking reminders.</li>
          <li>Your selected shop, service, preferred barber, date, time slot, and optional service notes.</li>
          <li>Queue status updates, check-in timestamps, cancellation or reschedule history, and ticket codes.</li>
        </ul>
        <p>For barber shop staff accounts, we store business email, display name, role, and a bcrypt-hashed password. Plaintext passwords are never stored.</p>

        <h2>2. How we use information</h2>
        <ul>
          <li>To issue digital queue tickets, display queue positions, and calculate estimated wait times.</li>
          <li>To prevent duplicate active bookings or queue tickets for the same phone number at the same shop.</li>
          <li>To allow authorized staff at the specific shop you booked with to manage check-in, service start, completion, and slot release.</li>
          <li>To maintain an operational booking history so disputes or missed slots can be reviewed fairly.</li>
        </ul>
        <p>We do not sell, rent, or trade customer phone numbers or booking records to advertisers or third-party data brokers.</p>

        <h2>3. Public queue privacy and shop isolation</h2>
        <p>Public shop pages only show anonymized queue positions, service durations, and estimated waiting times. Other customers cannot see your name, phone number, or email address. When viewing a ticket by its code, phone numbers are masked. Barber shop dashboards are tenant-isolated so one business cannot view or modify another business's records.</p>

        <h2>4. Local storage and cookies</h2>
        <p>Kramo uses minimal browser storage to keep the application working:</p>
        <ul>
          <li><strong>Session cookie / token:</strong> Used solely to keep authenticated barber shop staff signed in to the dashboard.</li>
          <li><strong>Recent tickets list (localStorage):</strong> Stores ticket codes you created or looked up on your device so you can reopen them quickly without retyping.</li>
        </ul>

        <h2>5. Contact</h2>
        <p>
          For privacy questions or data deletion requests before live launch, update and contact:<br />
          <strong>Operator:</strong> Kramo (legal entity name to be added prior to public launch)<br />
          <strong>Location:</strong> Vadodara, Gujarat, India<br />
          <strong>Email:</strong> privacy@your-custom-domain.example (replace before launch)
        </p>
      </article>
    </>
  );
}
