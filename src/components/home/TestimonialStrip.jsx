import { testimonials } from "../../data/landingData";

function TestimonialStrip() {
  return (
    <section className="container page-block">
      <div className="section-head">
        <p className="kicker">Testimonials</p>
        <h2>Businesses using Review Orbit AI</h2>
      </div>

      <div className="testimonial-grid">
        {testimonials.map((item) => (
          <article key={item.name} className="testimonial-card">
            <p className="quote">"{item.quote}"</p>
            <p className="person">{item.name}</p>
            <p className="role">{item.role}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

export default TestimonialStrip;
