import { featureList } from "../../data/landingData";

function FeatureGrid() {
  return (
    <section className="container page-block">
      <div className="section-head">
        <p className="kicker">Feature Stack</p>
        <h2>Everything required to run your AI review workflow</h2>
      </div>

      <div className="feature-grid">
        {featureList.map((feature) => {
          const Icon = feature.icon;

          return (
            <article key={feature.title} className="feature-card">
              <div className="feature-icon">
                <Icon size={20} />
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
