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
          <p className="kicker">Owner Dashboard</p>
          <h2>Launch your AI review flow in minutes</h2>
          <p>
            Sign up with email, phone, or Google. Add your business information once,
            generate your QR, and collect better customer feedback every day.
          </p>
        </div>

        <div className="inline-actions">
          <Link className="btn btn-primary" to="/auth?mode=signup">
            Start Free Setup
          </Link>
          <Link className="btn btn-outline" to="/about">
            Learn More
          </Link>
        </div>
      </section>
    </>
  );
}

export default HomePage;
