import { featureList } from "../../data/landingData";

function FeatureGrid() {
  return (
    <section id="how-it-works" className="container page-block">
      <div className="section-head">
        <p className="kicker">How It Works</p>
        <h2>Three simple steps</h2>
      </div>

      <div className="feature-grid">
        {featureList.map((feature, index) => {
          const Icon = feature.icon;

          return (
            <article key={feature.title} className="feature-card">
              <div className="feature-badge">{index + 1}</div>
              <div className="feature-icon">
                <Icon size={24} />
              </div>
              <h3>{feature.title}</h3>
              <p>{feature.description}</p>
            </article>
          );
        })}
      </div>
    </section>
  );
}

export default FeatureGrid;
