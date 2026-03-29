import { Link } from "react-router-dom";

function MainFooter() {
  return (
    <footer className="main-footer">
      <div className="container footer-grid">
        <section>
          <h3>WordOnMap</h3>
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
            <Link to="/contact">Contact</Link>
          </div>
        </section>

        <section>
          <h4>Legal</h4>
          <div className="footer-links">
            <Link to="/privacy">Privacy Policy</Link>
            <Link to="/contact">Support</Link>
          </div>
        </section>
      </div>

      <div className="container footer-bottom">
        <p>Copyright {new Date().getFullYear()} WordOnMap. All rights reserved.</p>
      </div>
    </footer>
  );
}

export default MainFooter;
