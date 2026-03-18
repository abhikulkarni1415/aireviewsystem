import { Link } from "react-router-dom";

function NotFoundPage() {
  return (
    <section className="container page-block">
      <div className="empty-state-card">
        <h1>Page not found</h1>
        <p>The page you are looking for does not exist or may have been moved.</p>
        <Link className="btn btn-primary" to="/">
          Back to Home
        </Link>
      </div>
    </section>
  );
}

export default NotFoundPage;
