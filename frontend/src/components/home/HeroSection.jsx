import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";

function HeroSection() {
  return (
    <section className="hero-section">
      <div className="container hero-grid-simple">
        <div>
          <p className="hero-pill">WordOnMap • AI Google Review Insights</p>
          <p className="kicker">Turn Visits Into Google Reviews</p>
          <h1>Professional review growth for local businesses with QR and AI.</h1>
          <p className="hero-copy">
            WordOnMap helps stores capture feedback in the moment, guide customers with a clean
            QR journey, and generate polished Google review drafts without adding friction.
          </p>

          <div className="hero-actions">
            <Link className="btn btn-primary" to="/auth?mode=signup">
              Get Started Free
              <ArrowRight size={18} />
            </Link>
            <Link className="btn btn-ghost" to="/about">
              See How It Works
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

export default HeroSection;
