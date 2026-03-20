import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";

function HeroSection() {
  return (
    <section className="hero-section">
      <div className="container hero-grid-simple">
        <div>
          <p className="kicker">Get More Google Reviews</p>
          <h1>Get better reviews with AI and QR codes.</h1>
          <p className="hero-copy">
            Create a QR code your customers love, get smart review drafts, and post to Google in minutes.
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
