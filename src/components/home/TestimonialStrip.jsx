import { testimonials } from "../../data/landingData";

function TestimonialStrip() {
  return (
    <section className="container page-block">
      <div className="section-head">
        <p className="kicker">What People Say</p>
        <h2>Loved by store owners</h2>
      </div>

      <div className="testimonial-grid">
        {testimonials.map((item) => (
          <article key={item.name} className="testimonial-card">
            <div className="stars">★★★★★</div>
            <p className="quote">"{item.quote}"</p>
            <div className="testimonial-author">
              <p className="person">{item.name}</p>
              <p className="role">{item.role}</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

export default TestimonialStrip;
