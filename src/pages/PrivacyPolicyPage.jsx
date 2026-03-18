function PrivacyPolicyPage() {
  return (
    <section className="container page-block legal-page">
      <p className="kicker">Privacy Policy</p>
      <h1>Privacy Policy for Review Orbit AI</h1>

      <p>
        This Privacy Policy explains what data we collect, why we collect it, and how it is used
        within Review Orbit AI.
      </p>

      <h2>1. Information we collect</h2>
      <p>
        We collect account and business details you provide during signup, such as name, phone,
        email, business name, business description, location, and product list.
      </p>

      <h2>2. How we use information</h2>
      <p>
        We use this information to authenticate users, generate AI-based review suggestions,
        create QR review links, and show dashboard analytics for your account.
      </p>

      <h2>3. Review content</h2>
      <p>
        Customer-generated and AI-generated review drafts are stored for workflow continuity.
        Customers can edit review text before final submission.
      </p>

      <h2>4. Third-party services</h2>
      <p>
        Your project can be connected to Firebase for authentication and database storage.
        Google Maps links are used to redirect users to your listing for manual review posting.
      </p>

      <h2>5. Data sharing</h2>
      <p>
        We do not sell your personal business data. We only share data with integrated services
        required to operate your configured workflow.
      </p>

      <h2>6. Security and retention</h2>
      <p>
        We apply reasonable technical safeguards. Data retention should be configured by your team
        based on legal and operational requirements.
      </p>

      <h2>7. Your control</h2>
      <p>
        You can update profile details from the dashboard at any time and request data deletion
        through your support workflow.
      </p>

      <h2>8. Contact</h2>
      <p>
        For privacy concerns or data requests, contact your application administrator or support
        team listed on the Contact page.
      </p>
    </section>
  );
}

export default PrivacyPolicyPage;
