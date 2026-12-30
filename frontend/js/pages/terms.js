/* Terms of Service page tailored to Kramo Barber Edition (Vadodara, Gujarat, India). */

export function renderTerms(container) {
  document.title = "Terms of Service | Kramo Barber Edition";
  container.innerHTML = `
    <div class="page-header">
      <div class="container container-narrow">
        <div class="breadcrumb">
          <a href="/" data-link>Home</a>
          <span>/</span>
          <span>Terms of Service</span>
        </div>
        <h1>Terms of Service</h1>
        <p>Conditions governing use of the Kramo Barber Edition platform by customers and participating barber shops.</p>
      </div>
    </div>

    <article class="container container-narrow legal-article">
      <p class="legal-meta">Last updated: December 29, 2026 &middot; Jurisdiction: Vadodara, Gujarat, India</p>

      <div class="alert alert-info" style="margin-bottom:24px;">
        <div>
          <strong>Pre-launch note:</strong> This document defines the terms for the Kramo Barber Edition platform. Before public launch, review these terms with a legal advisor if needed and replace placeholder contact details below with your verified business domain and email.
        </div>
      </div>

      <h2>1. Scope of service</h2>
      <p>Kramo provides appointment booking and live queue management software for independent barber shops. Kramo is a scheduling platform and does not provide haircuts, grooming services, or employ the barbers listed on the platform. Service quality, pricing accuracy, and hygiene remain the responsibility of each participating shop.</p>

      <h2>2. Estimated waiting times</h2>
      <p>Waiting times shown on Kramo are calculated from active queue entries, listed service durations, and barbers marked on duty. Because real-world grooming services may take more or less time than expected, all waiting times are provided strictly as estimates and are not guaranteed start times.</p>

      <h2>3. Approvals, appointments, grace period, and no-show policy</h2>
      <ul>
        <li>All customer-submitted appointment requests and walk-in queue requests enter as Pending Approval until accepted by the participating shop's admin. Held slots are released immediately if a request is declined or cancelled.</li>
        <li>Customers may cancel or reschedule pending or confirmed appointments directly from their ticket page before the shop marks the appointment as absent.</li>
        <li>Each participating shop sets a configurable grace period (for example 10 or 15 minutes after the scheduled start time).</li>
        <li>If a customer does not check in within the grace period or is absent when called in the walk-in queue, the shop may mark the entry as a No-show or Cancelled and release the slot for the next eligible customer.</li>
        <li>No mandatory deposits are collected in this version of Kramo. If optional deposits are introduced in future versions, payment terms will be clearly displayed before booking.</li>
      </ul>

      <h2>4. Acceptable use</h2>
      <p>Customers agree to enter accurate name and contact details and not to create duplicate, fraudulent, or automated bookings intended to block shop chairs. Participating barber shops agree to keep their opening hours, queue pause state, services, durations, and prices reasonably accurate and to protect customer contact details accessed through the dashboard.</p>

      <h2>5. Demo data notice</h2>
      <p>Sample shops labeled "Sample demo" (including sample addresses, phone numbers, and demo login accounts) exist solely to demonstrate product workflows. Bookings created on demo listings do not represent real barber appointments.</p>

      <h2>6. Availability and liability</h2>
      <p>We aim to keep Kramo reliable and accurate, but we do not guarantee uninterrupted uptime or error-free operation. To the fullest extent permitted by applicable law, Kramo is not liable for indirect or consequential losses arising from delayed appointments, queue pauses, shop closures, or network interruptions.</p>

      <h2>7. Governing law</h2>
      <p>These terms are governed by the laws of India. Any dispute arising out of the use of Kramo will be subject to the competent courts in Vadodara, Gujarat, India.</p>

      <h2>8. Changes and contact</h2>
      <p>We may update these terms as the product expands. Continued use of the platform after updates constitutes acceptance of the revised terms.<br />
      <strong>Operator:</strong> Kramo (legal entity name to be added prior to public launch)<br />
      <strong>Location:</strong> Vadodara, Gujarat, India<br />
      <strong>Email:</strong> support@your-custom-domain.example (replace before launch)</p>
    </article>
  `;
}
