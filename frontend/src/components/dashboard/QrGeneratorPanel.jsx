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

function drawRoundedRect(context, x, y, width, height, radius, fill = true) {
  context.beginPath();
  context.moveTo(x + radius, y);
  context.lineTo(x + width - radius, y);
  context.quadraticCurveTo(x + width, y, x + width, y + radius);
  context.lineTo(x + width, y + height - radius);
  context.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  context.lineTo(x + radius, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - radius);
  context.lineTo(x, y + radius);
  context.quadraticCurveTo(x, y, x + radius, y);
  context.closePath();

  if (fill) {
    context.fill();
  } else {
    context.stroke();
  }
}

function drawHexagonPath(context, centerX, centerY, width, height) {
  const halfWidth = width / 2;
  const halfHeight = height / 2;
  const shoulder = height * 0.18;

  context.beginPath();
  context.moveTo(centerX, centerY - halfHeight);
  context.lineTo(centerX + halfWidth, centerY - halfHeight + shoulder);
  context.lineTo(centerX + halfWidth, centerY + halfHeight - shoulder);
  context.lineTo(centerX, centerY + halfHeight);
  context.lineTo(centerX - halfWidth, centerY + halfHeight - shoulder);
  context.lineTo(centerX - halfWidth, centerY - halfHeight + shoulder);
  context.closePath();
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
        const safeBusinessName =
          qrBusinessName.length > 42 ? `${qrBusinessName.slice(0, 39)}…` : qrBusinessName;

        const canvas = document.createElement("canvas");
        canvas.width = 540;
        canvas.height = 720;

        const context = canvas.getContext("2d");
        if (!context) {
          URL.revokeObjectURL(blobUrl);
          setFeedbackMessage("Unable to prepare QR download.");
          return;
        }

        context.fillStyle = "#f5f9ff";
        context.fillRect(0, 0, canvas.width, canvas.height);

        context.shadowColor = "rgba(17, 24, 39, 0.08)";
        context.shadowBlur = 24;
        context.shadowOffsetY = 10;
        context.fillStyle = "#ffffff";
        drawRoundedRect(context, 26, 24, canvas.width - 52, canvas.height - 48, 26);
        context.shadowColor = "transparent";
        context.shadowBlur = 0;
        context.shadowOffsetY = 0;

        context.fillStyle = "rgba(66, 133, 244, 0.035)";
        drawHexagonPath(context, canvas.width / 2, canvas.height / 2 + 8, 410, 610);
        context.fill();

        context.lineWidth = 3;
        context.strokeStyle = "rgba(66, 133, 244, 0.22)";
        drawHexagonPath(context, canvas.width / 2, canvas.height / 2 + 8, 410, 610);
        context.stroke();

        context.textAlign = "center";
        context.textBaseline = "middle";
        context.fillStyle = "#162336";
        context.font = "700 26px 'Space Grotesk', sans-serif";
        context.fillText("Review us on", canvas.width / 2, 82);

        context.font = "700 30px 'Space Grotesk', sans-serif";
        const googleLetters = [
          { text: "G", color: "#4285F4" },
          { text: "o", color: "#EA4335" },
          { text: "o", color: "#FBBC05" },
          { text: "g", color: "#4285F4" },
          { text: "l", color: "#34A853" },
          { text: "e", color: "#EA4335" },
        ];
        const reviewText = " Review";
        const googleWidth = googleLetters.reduce(
          (sum, letter) => sum + context.measureText(letter.text).width,
          0
        );
        const reviewWidth = context.measureText(reviewText).width;
        let cursorX = (canvas.width - googleWidth - reviewWidth) / 2;

        googleLetters.forEach(({ text, color }) => {
          const textWidth = context.measureText(text).width;
          context.fillStyle = color;
          context.fillText(text, cursorX + textWidth / 2, 122);
          cursorX += textWidth;
        });

        context.fillStyle = "#162336";
        context.fillText(reviewText, cursorX + reviewWidth / 2, 122);

        const frameSize = 236;
        const frameX = Math.round((canvas.width - frameSize) / 2);
        const frameY = 168;
        const frameGradient = context.createLinearGradient(
          frameX,
          frameY,
          frameX + frameSize,
          frameY + frameSize
        );
        frameGradient.addColorStop(0, "#4285F4");
        frameGradient.addColorStop(0.35, "#34A853");
        frameGradient.addColorStop(0.68, "#FBBC05");
        frameGradient.addColorStop(1, "#EA4335");

        context.fillStyle = frameGradient;
        drawRoundedRect(context, frameX - 6, frameY - 6, frameSize + 12, frameSize + 12, 22);

        context.fillStyle = "#ffffff";
        drawRoundedRect(context, frameX, frameY, frameSize, frameSize, 18);

        const qrX = Math.round(frameX + (frameSize - image.width) / 2);
        const qrY = Math.round(frameY + (frameSize - image.height) / 2);
        context.drawImage(image, qrX, qrY);

        context.fillStyle = "#162336";
        context.font = "700 20px 'Space Grotesk', sans-serif";
        context.fillText(safeBusinessName, canvas.width / 2, frameY + frameSize + 42);

        context.font = "600 15px 'Space Grotesk', sans-serif";
        const poweredByPrefix = "Powered by ";
        const poweredByBrand = "WordOnMap";
        const prefixWidth = context.measureText(poweredByPrefix).width;
        const brandWidth = context.measureText(poweredByBrand).width;
        let poweredX = (canvas.width - prefixWidth - brandWidth) / 2;

        context.fillStyle = "#5C6880";
        context.fillText(poweredByPrefix, poweredX + prefixWidth / 2, frameY + frameSize + 74);
        poweredX += prefixWidth;
        context.fillStyle = "#145DA8";
        context.fillText(poweredByBrand, poweredX + brandWidth / 2, frameY + frameSize + 74);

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
            <p className="qr-title">Review us on</p>
            <div className="qr-google-review" aria-label="Google Review">
              <span className="google-word" aria-hidden="true">
                <span className="google-blue">G</span>
                <span className="google-red">o</span>
                <span className="google-yellow">o</span>
                <span className="google-blue">g</span>
                <span className="google-green">l</span>
                <span className="google-red">e</span>
              </span>
              <span className="qr-review-text">Review</span>
            </div>
            <div className="qr-gap" />
            <div className="qr-code-frame">
              <QRCodeSVG
                value={buildReviewPageUrl(latestLink.slug)}
                size={168}
                bgColor="#ffffff"
                fgColor="#111827"
                includeMargin
              />
            </div>
            <p className="qr-business-name">{qrBusinessName}</p>
            <p className="qr-powered-by">
              Powered by <span>WordOnMap</span>
            </p>
          </div>

          <div className="qr-details">
            <h4>{qrBusinessName || "Your Store"}</h4>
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
