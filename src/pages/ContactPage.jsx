import { useState } from "react";

function ContactPage() {
  const [submitted, setSubmitted] = useState(false);
  const [contactForm, setContactForm] = useState({
    name: "",
    email: "",
    subject: "",
    message: "",
  });

  const handleChange = (event) => {
    const { name, value } = event.target;
    setContactForm((previousState) => ({
      ...previousState,
      [name]: value,
    }));
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    setSubmitted(true);
  };

  return (
    <section className="container page-block">
      <div className="section-head">
        <p className="kicker">Contact Us</p>
        <h1>Let us help you launch your review system</h1>
      </div>

      <div className="contact-layout">
        <article className="contact-card">
          <h3>Support Channels</h3>
          <p>Email: support@revieworbit.ai</p>
          <p>Phone: +91 90000 00000</p>
          <p>Hours: Monday to Saturday, 10:00 AM - 7:00 PM</p>
        </article>

        <article className="contact-card">
          <h3>Send a message</h3>
          {submitted ? (
            <p>Thank you. Your message has been queued and we will contact you soon.</p>
          ) : (
            <form className="form-grid" onSubmit={handleSubmit}>
              <label>
                Full Name
                <input
                  type="text"
                  name="name"
                  value={contactForm.name}
                  onChange={handleChange}
                  required
                />
              </label>

              <label>
                Email
                <input
                  type="email"
                  name="email"
                  value={contactForm.email}
                  onChange={handleChange}
                  required
                />
              </label>

              <label className="span-2">
                Subject
                <input
                  type="text"
                  name="subject"
                  value={contactForm.subject}
                  onChange={handleChange}
                  required
                />
              </label>

              <label className="span-2">
                Message
                <textarea
                  name="message"
                  value={contactForm.message}
                  onChange={handleChange}
                  rows={5}
                  required
                />
              </label>

              <div className="span-2 inline-actions">
                <button type="submit" className="btn btn-primary">
                  Submit
                </button>
              </div>
            </form>
          )}
        </article>
      </div>
    </section>
  );
}

export default ContactPage;
