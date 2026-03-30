import { useMemo, useState } from "react";
import { Mail, X } from "lucide-react";
import { saveContactMessage } from "../../services/supportService";

const CONTACT_EMAIL = "contactus@roadonmap.com";

const COUNTRY_OPTIONS = [
  { code: "+91", label: "India (+91)" },
  { code: "+1", label: "United States (+1)" },
  { code: "+44", label: "United Kingdom (+44)" },
  { code: "+61", label: "Australia (+61)" },
  { code: "+971", label: "United Arab Emirates (+971)" },
  { code: "+65", label: "Singapore (+65)" },
  { code: "+81", label: "Japan (+81)" },
  { code: "+49", label: "Germany (+49)" },
];

function ContactModal({ open, onClose }) {
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [contactForm, setContactForm] = useState({
    name: "",
    email: "",
    countryCode: "+91",
    phoneNumber: "",
    message: "",
  });

  const fullPhoneNumber = useMemo(() => {
    return `${contactForm.countryCode} ${String(contactForm.phoneNumber || "").trim()}`.trim();
  }, [contactForm.countryCode, contactForm.phoneNumber]);

  if (!open) {
    return null;
  }

  const handleChange = (event) => {
    const { name, value } = event.target;
    setContactForm((previousState) => ({
      ...previousState,
      [name]: value,
    }));
  };

  const handleClose = () => {
    if (submitting) {
      return;
    }

    onClose?.();
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setErrorMessage("");

    try {
      await saveContactMessage({
        inquiryType: "contact",
        name: contactForm.name,
        email: contactForm.email,
        subject: "Contact request",
        message: contactForm.message,
        phoneCountryCode: contactForm.countryCode,
        phoneNumber: fullPhoneNumber,
      });
      setSubmitted(true);
    } catch (error) {
      setErrorMessage(error.message || "Unable to submit your message right now.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="contact-modal-overlay" onClick={handleClose}>
      <div className="contact-modal-card" onClick={(event) => event.stopPropagation()}>
        <div className="contact-modal-header">
          <div>
            <p className="kicker">Contact Us</p>
            <h3>Talk to RoadOnMap</h3>
          </div>
          <button type="button" className="contact-modal-close" onClick={handleClose} aria-label="Close contact popup">
            <X size={18} />
          </button>
        </div>

        <div className="contact-email-bar">
          <Mail size={16} />
          <span>{CONTACT_EMAIL}</span>
        </div>

        {submitted ? (
          <div className="contact-modal-success">
            <p className="success-text">Thank you. Your message has been submitted successfully.</p>
            <div className="inline-actions">
              <button type="button" className="btn btn-primary" onClick={handleClose}>
                Close
              </button>
            </div>
          </div>
        ) : (
          <form className="form-grid" onSubmit={handleSubmit}>
            <label>
              Full Name
              <input type="text" name="name" value={contactForm.name} onChange={handleChange} required />
            </label>

            <label>
              Email
              <input type="email" name="email" value={contactForm.email} onChange={handleChange} required />
            </label>

            <label>
              Country Code
              <select name="countryCode" value={contactForm.countryCode} onChange={handleChange} required>
                {COUNTRY_OPTIONS.map((option) => (
                  <option key={option.code} value={option.code}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Phone Number
              <input
                type="tel"
                name="phoneNumber"
                value={contactForm.phoneNumber}
                onChange={handleChange}
                placeholder="9876543210"
                required
              />
            </label>

            <label className="span-2">
              Message
              <textarea name="message" value={contactForm.message} onChange={handleChange} rows={5} required />
            </label>

            {errorMessage && <p className="error-text span-2">{errorMessage}</p>}

            <div className="span-2 inline-actions">
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? "Submitting..." : "Submit"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export default ContactModal;