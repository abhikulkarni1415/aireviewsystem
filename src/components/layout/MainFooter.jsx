import { Link } from "react-router-dom";
import BrandMark from "../common/BrandMark";

function MainFooter({ onOpenContact }) {
  return (
    <footer className="main-footer">
      <div className="container footer-grid">
        <section>
          <BrandMark className="brand-badge" title="WordOnMap" />
          <p>
            Turn in-store visits into stronger Google credibility with branded QR journeys,
            AI-assisted review drafting, and owner-first control over every interaction.
          </p>
        </section>

        <section>
          <h4>Explore</h4>
          <div className="footer-links">
            <Link to="/">Home</Link>
            <Link to="/about">About</Link>
            <button type="button" className="footer-link-button" onClick={onOpenContact}>Contact</button>
          </div>
        </section>

        <section>
          <h4>Legal</h4>
          <div className="footer-links">
            <Link to="/privacy">Privacy Policy</Link>
            <button type="button" className="footer-link-button" onClick={onOpenContact}>Support</button>
          </div>
        </section>
      </div>

      <div className="container footer-bottom">
        <p>Copyright 2026 @ WordOnMap. All rights reserved.</p>
      </div>
    </footer>
  );
}

export default MainFooter;
