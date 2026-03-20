import { Link } from "react-router-dom";
import FeatureGrid from "../components/home/FeatureGrid";
import HeroSection from "../components/home/HeroSection";
import TestimonialStrip from "../components/home/TestimonialStrip";

function HomePage() {
  return (
    <>
      <HeroSection />
      <FeatureGrid />
      <TestimonialStrip />

      <section className="container page-block cta-band">
        <div>
          <h2>Ready to get more reviews?</h2>
          <p>
            Set up in 5 minutes. No complicated setup, no monthly fees. Just a QR code and AI-powered review suggestions.
          </p>
        </div>

        <div className="inline-actions">
          <Link className="btn btn-primary" to="/auth?mode=signup">
            Start Now
          </Link>
        </div>
      </section>
    </>
  );
}

export default HomePage;
