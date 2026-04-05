import { Copy, Download, ExternalLink, QrCode, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { resolveGooglePlaceId } from "../../services/profileService";

const TEMP_PLACE_ID_FINDER_URL = "http://localhost:5175";
const MAX_PLACE_ID_RETRIES = 3;
const RAW_PUBLIC_APP_URL = String(import.meta.env.VITE_PUBLIC_APP_URL || "").trim();
const PUBLIC_APP_URL = (
  (typeof window !== "undefined" &&
  import.meta.env.PROD &&
  /https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(RAW_PUBLIC_APP_URL)
    ? window.location.origin
    : RAW_PUBLIC_APP_URL || "https://wordonmap.com")
).replace(/\/$/, "");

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

function buildReviewPageUrl(slug) {
  return `${PUBLIC_APP_URL}/r/${slug}`;
}

function QrGeneratorPanel({
  profile,
  links,
  onCreateLink,
  creating,
  subscriptionSummary,
  missingProfileFields = [],
}) {
  const [googleMapsUrl, setGoogleMapsUrl] = useState("");
  const [manualPlaceId, setManualPlaceId] = useState("");
  const [showManualPlaceIdInput, setShowManualPlaceIdInput] = useState(false);
  const [placeIdRetryCount, setPlaceIdRetryCount] = useState(0);
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [resolving, setResolving] = useState(false);
  const [pendingConfirmation, setPendingConfirmation] = useState(null);
  const qrBlockRef = useRef(null);

  const latestLink = useMemo(() => links[0] || null, [links]);
  const isProfileComplete = missingProfileFields.length === 0;
  const qrBusinessName =
    String(profile?.businessName || latestLink?.businessName || "Business Name").trim() ||
    "Business Name";
  const qrBrandDomain = String(PUBLIC_APP_URL)
    .replace(/^https?:\/\//i, "")
    .replace(/^www\./i, "");

  const handleResolveAndPreview = async (event) => {
    event.preventDefault();
    setFeedbackMessage("");

    if (!googleMapsUrl.startsWith("http")) {
      setFeedbackMessage("Please enter a valid Google Maps URL starting with http.");
      return;
    }

    setResolving(true);
    try {
      const result = await resolveGooglePlaceId({
        googleMapsUrl,
        businessName: profile?.businessName || "",
        businessLocation: profile?.businessLocation || "",
        manualPlaceId,
      });

      if (result.placeId) {
        setPendingConfirmation({
          placeId: result.placeId,
          businessName: result.resolvedBusinessName || profile?.businessName || "",
          businessLocation: result.resolvedLocation || profile?.businessLocation || "",
          googleMapsUrl,
          manualPlaceId: result.placeId,
        });
      } else {
        const nextRetryCount = placeIdRetryCount + 1;
        const remainingRetries = Math.max(MAX_PLACE_ID_RETRIES - nextRetryCount, 0);
        setPlaceIdRetryCount(nextRetryCount);

        if (nextRetryCount < MAX_PLACE_ID_RETRIES) {
          setFeedbackMessage(
            `${result.error || "Could not resolve Place ID."} Retry ${remainingRetries} more time(s) before manual Place ID option appears.`
          );
        } else {
          setFeedbackMessage(result.error || "Could not resolve Place ID. Please enter it manually below.");
          setShowManualPlaceIdInput(true);
        }
      }
    } catch (error) {
      setFeedbackMessage(error?.message || "Unable to resolve Place ID.");
    } finally {
      setResolving(false);
    }
  };

  const handleConfirmCreate = async () => {
    if (!pendingConfirmation) return;
    const {
      googleMapsUrl: confirmedUrl,
      manualPlaceId: confirmedPlaceId,
      businessName: confirmedBusinessName,
      businessLocation: confirmedBusinessLocation,
    } = pendingConfirmation;
    setPendingConfirmation(null);
    setFeedbackMessage("");

    try {
      await onCreateLink(confirmedUrl, confirmedPlaceId, confirmedBusinessName, confirmedBusinessLocation);
      setGoogleMapsUrl("");
      setManualPlaceId("");
      setShowManualPlaceIdInput(false);
      setPlaceIdRetryCount(0);
      setFeedbackMessage("New review QR link generated successfully.");
    } catch (error) {
      setFeedbackMessage(error?.message || "Unable to generate QR link.");
    }
  };

  const handleCancelConfirmation = () => {
    setPendingConfirmation(null);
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

      {!isProfileComplete && (
        <p className="error-text">
          Complete all profile fields before generating a QR code. Missing: {missingProfileFields.join(", ")}.
        </p>
      )}

      <form className="form-grid" onSubmit={handleResolveAndPreview}>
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
            disabled={resolving || creating || !subscriptionSummary || !isProfileComplete}
          >
            <QrCode size={16} />
            {resolving ? "Resolving Place ID..." : creating ? "Generating..." : "Create Review QR"}
          </button>
        </div>
      </form>

      {pendingConfirmation && (
        <div className="confirm-overlay">
          <div className="confirm-modal">
            <h3>Confirm Your Business</h3>
            <p>Please verify the details below before generating your QR code.</p>

            <div className="confirm-field">
              <strong>Business Name</strong>
              <span>{pendingConfirmation.businessName || "—"}</span>
            </div>
            <div className="confirm-field">
              <strong>Business Location</strong>
              <span>{pendingConfirmation.businessLocation || "—"}</span>
            </div>
            <div className="confirm-field">
              <strong>Google Place ID</strong>
              <span>{pendingConfirmation.placeId}</span>
            </div>

            <p className="small-note" style={{ marginTop: "0.75rem" }}>
              This QR code will be linked to this Place ID. You can generate only one QR per place within a subscription period.
            </p>

            <div className="inline-actions">
              <button
                type="button"
                className="btn btn-primary"
                disabled={creating}
                onClick={handleConfirmCreate}
              >
                <QrCode size={16} />
                {creating ? "Generating..." : "Confirm & Generate QR"}
              </button>
              <button
                type="button"
                className="btn btn-outline"
                onClick={handleCancelConfirmation}
              >
                <X size={16} />
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {feedbackMessage && <p className="feedback-text">{feedbackMessage}</p>}

      {latestLink && (
        <section className="qr-highlight">
          <div className="qr-block" ref={qrBlockRef}>
            <p className="qr-title">WordOnMap</p>
            <p className="qr-tagline">AI Google Review Insights</p>
            <p className="qr-domain">{qrBrandDomain}</p>
            <div className="qr-gap" />
            <QRCodeSVG value={buildReviewPageUrl(latestLink.slug)} size={160} />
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
            <p className="mono-text">{buildReviewPageUrl(latestLink.slug)}</p>
            <div className="inline-actions">
              <button
                type="button"
                className="btn btn-small btn-outline"
                onClick={() => copyReviewLink(buildReviewPageUrl(latestLink.slug))}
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
                href={buildReviewPageUrl(latestLink.slug)}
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
                  onClick={() => copyReviewLink(buildReviewPageUrl(linkItem.slug))}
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
