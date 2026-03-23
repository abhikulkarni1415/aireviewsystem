import { Copy, ExternalLink, QrCode } from "lucide-react";
import { useMemo, useState } from "react";
import { QRCodeSVG } from "qrcode.react";

function formatDate(timestamp) {
  if (!timestamp) {
    return "-";
  }

  return new Date(timestamp).toLocaleString();
}

function QrGeneratorPanel({ profile, links, onCreateLink, creating, subscriptionSummary }) {
  const [googleMapsUrl, setGoogleMapsUrl] = useState("");
  const [feedbackMessage, setFeedbackMessage] = useState("");

  const latestLink = useMemo(() => links[0] || null, [links]);

  const handleCreateLink = async (event) => {
    event.preventDefault();

    if (!googleMapsUrl.startsWith("http")) {
      setFeedbackMessage("Please enter a valid Google Maps URL starting with http.");
      return;
    }

    await onCreateLink(googleMapsUrl);
    setGoogleMapsUrl("");
    setFeedbackMessage("New review QR link generated successfully.");
  };

  const copyReviewLink = async (url) => {
    if (!url) {
      return;
    }

    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
      setFeedbackMessage("Review link copied.");
      return;
    }

    setFeedbackMessage("Copy is not supported in this browser.");
  };

  return (
    <article className="card-block">
      <div className="card-heading-row">
        <div>
          <p className="kicker">Review QR</p>
          <h3>Generate review page links for your store</h3>
        </div>
      </div>

      {subscriptionSummary ? (
        <p className="small-note">
          Plan: {subscriptionSummary.planId || "Active"} | Valid till: {formatDate(subscriptionSummary.subscriptionEndAt)} | Remaining: {subscriptionSummary.remainingLabel}
        </p>
      ) : (
        <p className="error-text">
          No active subscription found. Purchase a plan to create and use QR links.
        </p>
      )}

      <form className="form-grid" onSubmit={handleCreateLink}>
        <label className="span-2">
          Google Maps Store URL
          <input
            type="url"
            name="googleMapsUrl"
            value={googleMapsUrl}
            onChange={(event) => setGoogleMapsUrl(event.target.value)}
            placeholder="https://maps.google.com/..."
            required
          />
        </label>

        <div className="span-2 inline-actions">
          <button
            type="submit"
            className="btn btn-primary"
            disabled={creating || !subscriptionSummary}
          >
            <QrCode size={16} />
            {creating ? "Generating..." : "Create Review QR"}
          </button>
        </div>
      </form>

      {feedbackMessage && <p className="feedback-text">{feedbackMessage}</p>}

      {latestLink && (
        <section className="qr-highlight">
          <div className="qr-block">
            <QRCodeSVG value={`${window.location.origin}/r/${latestLink.slug}`} size={160} />
          </div>

          <div className="qr-details">
            <h4>{profile?.businessName || latestLink.businessName || "Your Store"}</h4>
            <p>Created: {formatDate(latestLink.createdAt)}</p>
            <p className="mono-text">{`${window.location.origin}/r/${latestLink.slug}`}</p>
            <div className="inline-actions">
              <button
                type="button"
                className="btn btn-small btn-outline"
                onClick={() => copyReviewLink(`${window.location.origin}/r/${latestLink.slug}`)}
              >
                <Copy size={14} />
                Copy Link
              </button>
              <a
                className="btn btn-small btn-ghost"
                href={`${window.location.origin}/r/${latestLink.slug}`}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={14} />
                Open Page
              </a>
            </div>
          </div>
        </section>
      )}

      <div className="table-card">
        <h4>Existing QR Links</h4>
        {links.length === 0 ? (
          <p>No links yet. Generate your first QR link above.</p>
        ) : (
          <div className="mini-table">
            {links.map((linkItem) => (
              <div className="mini-table-row" key={linkItem.slug}>
                <div>
                  <p className="table-main">{linkItem.businessName}</p>
                  <p className="table-sub">/r/{linkItem.slug}</p>
                </div>
                <div>
                  <p className="table-sub">Views: {linkItem.clicks || 0}</p>
                </div>
                <button
                  type="button"
                  className="btn btn-small btn-outline"
                  onClick={() => copyReviewLink(`${window.location.origin}/r/${linkItem.slug}`)}
                >
                  <Copy size={14} />
                  Copy
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}

export default QrGeneratorPanel;
