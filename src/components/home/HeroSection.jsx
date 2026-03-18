import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { heroStats } from "../../data/landingData";

function HeroSection() {
  return (
    <section className="hero-section">
      <div className="container hero-grid">
        <div>
          <p className="kicker">AI Based Google Review Platform</p>
          <h1>Turn every customer visit into a meaningful Google review.</h1>
          <p className="hero-copy">
            Let each store owner generate its own QR code, route customers to a custom review
            page, and publish better feedback with editable AI suggestions.
          </p>

          <div className="hero-actions">
            <Link className="btn btn-primary" to="/auth?mode=signup">
              Create Account
              <ArrowRight size={18} />
            </Link>
            <Link className="btn btn-ghost" to="/dashboard">
              Open Dashboard
            </Link>
          </div>
        </div>

        <aside className="hero-panel">
          <h3>What your team gets</h3>
          <ul>
            <li>Email, phone, and Google sign-in</li>
            <li>Business-specific AI review suggestions</li>
            <li>Editable comments before submission</li>
            <li>Direct Google Maps review routing</li>
          </ul>
        </aside>
      </div>

      <div className="container stat-grid">
        {heroStats.map((item) => (
          <article key={item.label} className="stat-card">
            <p className="stat-value">{item.value}</p>
            <p className="stat-label">{item.label}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

export default HeroSection;
