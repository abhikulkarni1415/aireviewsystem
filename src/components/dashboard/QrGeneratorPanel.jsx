import { Copy, Download, ExternalLink, QrCode } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";

const TEMP_PLACE_ID_FINDER_URL = "http://localhost:5175";
const MAX_PLACE_ID_RETRIES = 3;

function formatDate(timestamp) {
  if (!timestamp) {
    return "-";
  }

  return new Date(timestamp).toLocaleString();
}

function extractPlaceIdFromText(value) {
  const match = String(value || "").match(/ChI[A-Za-z0-9_-]{8,}/);
  return match ? match[0] : "";
}

function getPlaceIdForDisplay(linkItem) {
  return String(linkItem?.googlePlaceId || "").trim() || extractPlaceIdFromText(linkItem?.googleMapsUrl);
}

function QrGeneratorPanel({ profile, links, onCreateLink, creating, subscriptionSummary }) {
  const [googleMapsUrl, setGoogleMapsUrl] = useState("");
  const [manualPlaceId, setManualPlaceId] = useState("");
  const [showManualPlaceIdInput, setShowManualPlaceIdInput] = useState(false);
  const [placeIdRetryCount, setPlaceIdRetryCount] = useState(0);
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const qrBlockRef = useRef(null);

  const latestLink = useMemo(() => links[0] || null, [links]);
  const qrBusinessName =
    String(profile?.businessName || latestLink?.businessName || "Business Name").trim() ||
    "Business Name";
  const qrBrandDomain =
    typeof window === "undefined"
      ? "wordonmap.app"
      : String(window.location.host || "wordonmap.app").replace(/^www\./i, "");

  const handleCreateLink = async (event) => {
    event.preventDefault();
    setFeedbackMessage("");

    if (!googleMapsUrl.startsWith("http")) {
      setFeedbackMessage("Please enter a valid Google Maps URL starting with http.");
      return;
    }

    try {
      await onCreateLink(googleMapsUrl, manualPlaceId);
      setGoogleMapsUrl("");
      setManualPlaceId("");
      setShowManualPlaceIdInput(false);
      setPlaceIdRetryCount(0);
      setFeedbackMessage("New review QR link generated successfully.");
    } catch (error) {
      const message = error?.message || "Unable to generate QR link.";
      const nextRetryCount = placeIdRetryCount + 1;
      const remainingRetries = Math.max(MAX_PLACE_ID_RETRIES - nextRetryCount, 0);

      if (/add place id manually|place id/i.test(message) && nextRetryCount < MAX_PLACE_ID_RETRIES) {
        setPlaceIdRetryCount(nextRetryCount);
        setFeedbackMessage(
          `${message} Retry ${remainingRetries} more time(s) before manual Place ID option appears.`
        );
        return;
      }

      setFeedbackMessage(message);
      setPlaceIdRetryCount(nextRetryCount);

      if (/add place id manually|place id/i.test(message) && nextRetryCount >= MAX_PLACE_ID_RETRIES) {
        setShowManualPlaceIdInput(true);
      }
    }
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

  const downloadQrCode = async () => {
    const svgNode = qrBlockRef.current?.querySelector("svg");
    if (!svgNode || !latestLink?.slug) {
      setFeedbackMessage("QR code is not ready yet.");
      return;
    }

    try {
      const serializer = new XMLSerializer();
      const serializedSvg = serializer.serializeToString(svgNode);
      const svgBlob = new Blob([serializedSvg], {
        type: "image/svg+xml;charset=utf-8",
      });
      const blobUrl = URL.createObjectURL(svgBlob);

      const image = new Image();
      image.onload = () => {
        const padding = 20;
        const topContentHeight = 110;
        const qrTopGap = 20;
        const businessNameHeight = 48;
        const headingLine1 = "WordOnMap";
        const headingLine2 = "AI Google Review Insights";
        const headingLine3 = qrBrandDomain;
        const safeBusinessName = qrBusinessName.slice(0, 48);

        const canvas = document.createElement("canvas");
        canvas.width = Math.max(460, image.width + padding * 2);
        canvas.height = topContentHeight + qrTopGap + image.height + businessNameHeight + padding;

        const context = canvas.getContext("2d");
        if (!context) {
          URL.revokeObjectURL(blobUrl);
          setFeedbackMessage("Unable to prepare QR download.");
          return;
        }

        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);

          context.fillStyle = "#145DA8";
        context.textAlign = "center";
        context.textBaseline = "middle";

        context.font = "700 34px 'Fraunces', serif";
  context.fillText(headingLine1, canvas.width / 2, 34);

  context.font = "600 18px 'Space Grotesk', sans-serif";
        context.fillStyle = "#162336";
  context.fillText(headingLine2, canvas.width / 2, 64);

  context.font = "600 16px 'Space Grotesk', sans-serif";
        context.fillStyle = "#5C6880";
  context.fillText(headingLine3, canvas.width / 2, 90);

  const qrX = Math.round((canvas.width - image.width) / 2);
  const qrY = topContentHeight + qrTopGap;
  context.drawImage(image, qrX, qrY);

  context.font = "700 22px 'Space Grotesk', sans-serif";
  context.fillStyle = "#0B3F78";
  context.fillText(safeBusinessName, canvas.width / 2, qrY + image.height + 28);

        const downloadUrl = canvas.toDataURL("image/png");
        const anchor = document.createElement("a");
        anchor.href = downloadUrl;
        anchor.download = `${latestLink.slug}-wordonmap-qr.png`;
        anchor.click();

        URL.revokeObjectURL(blobUrl);
        setFeedbackMessage("QR code downloaded.");
      };

      image.onerror = () => {
        URL.revokeObjectURL(blobUrl);
        setFeedbackMessage("Unable to render QR image for download.");
      };

      image.src = blobUrl;
    } catch (error) {
      setFeedbackMessage("QR download failed. Please try again.");
    }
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
            onChange={(event) => {
              setGoogleMapsUrl(event.target.value);
              setPlaceIdRetryCount(0);
              setShowManualPlaceIdInput(false);
              setManualPlaceId("");
            }}
            placeholder="https://maps.google.com/..."
            required
          />
        </label>

        {showManualPlaceIdInput && (
          <>
            <label className="span-2">
              Place ID (Manual Fallback)
              <input
                type="text"
                name="manualPlaceId"
                value={manualPlaceId}
                onChange={(event) => setManualPlaceId(event.target.value)}
                placeholder="ChIJ..."
                required
              />
            </label>

            <div className="span-2 inline-actions">
              <a
                className="btn btn-small btn-outline"
                href={TEMP_PLACE_ID_FINDER_URL}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={14} />
                Find Place ID Using URL
              </a>
            </div>
          </>
        )}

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
          <div className="qr-block" ref={qrBlockRef}>
            <p className="qr-title">WordOnMap</p>
            <p className="qr-tagline">AI Google Review Insights</p>
            <p className="qr-domain">{qrBrandDomain}</p>
            <div className="qr-gap" />
            <QRCodeSVG value={`${window.location.origin}/r/${latestLink.slug}`} size={160} />
            <p className="qr-business-name">{qrBusinessName}</p>
          </div>

          <div className="qr-details">
            <h4>{profile?.businessName || latestLink.businessName || "Your Store"}</h4>
            <p>Created: {formatDate(latestLink.createdAt)}</p>
            <p className="table-sub">
              Place ID: {getPlaceIdForDisplay(latestLink) || "Not resolved yet"}
            </p>
            {latestLink.placeIdResolutionError && !getPlaceIdForDisplay(latestLink) ? (
              <p className="error-text">{latestLink.placeIdResolutionError}</p>
            ) : null}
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
              <button
                type="button"
                className="btn btn-small btn-outline"
                onClick={downloadQrCode}
              >
                <Download size={14} />
                Download QR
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
                  <p className="table-sub">
                    Place ID: {getPlaceIdForDisplay(linkItem) || "Not resolved yet"}
                  </p>
                  {linkItem.placeIdResolutionError && !getPlaceIdForDisplay(linkItem) ? (
                    <p className="error-text">{linkItem.placeIdResolutionError}</p>
                  ) : null}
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
