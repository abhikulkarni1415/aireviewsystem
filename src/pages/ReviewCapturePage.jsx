import { ArrowLeft, ExternalLink, WandSparkles, Copy, Check } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import RatingPicker from "../components/review/RatingPicker";
import { generateAiReviewSuggestion } from "../services/aiReviewService";
import {
  getReviewLinkBySlug,
  getUserProfile,
  incrementReviewLinkClick,
  saveReviewSubmission,
} from "../services/profileService";

function resolveReviewPageError(error) {
  const message =
    error instanceof Error && error.message
      ? error.message
      : "Unknown Firebase error.";

  if (/insufficient permissions|permission-denied|missing or insufficient/i.test(message)) {
    return "Unable to load this review link due to Firestore rules. Allow public read on reviewLinks and keep users private (the page can still load without users read).";
  }

  if (/network|failed to fetch|offline|listen|webchannel/i.test(message)) {
    return "Unable to load this review link due to a Firestore network/transport issue. Try again, disable VPN/proxy/ad-blockers, or enable Firestore long polling.";
  }

  return `Unable to load this review link. ${message}`;
}

function ReviewCapturePage() {
  const { slug } = useParams();

  const [loadingPage, setLoadingPage] = useState(true);
  const [reviewLink, setReviewLink] = useState(null);
  const [ownerProfile, setOwnerProfile] = useState(null);

  const [rating, setRating] = useState(5);
  const [customerName, setCustomerName] = useState("");
  const [extraNotes, setExtraNotes] = useState("");
  const [reviewText, setReviewText] = useState("");
  const [aiProvider, setAiProvider] = useState("demo");
  const [providerNotice, setProviderNotice] = useState("");

  const [generating, setGenerating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    let active = true;

    const loadReviewPage = async () => {
      setLoadingPage(true);
      setErrorMessage("");

      try {
        const linkDetails = await getReviewLinkBySlug(slug);
        if (!linkDetails) {
          if (active) {
            setReviewLink(null);
            setOwnerProfile(null);
          }
          return;
        }

        if (active) {
          setReviewLink(linkDetails);
        }

        try {
          await incrementReviewLinkClick(slug);
        } catch (error) {
          // Keep page usable even if click increment permission is restricted.
        }

        let profileDetails = null;
        try {
          profileDetails = await getUserProfile(linkDetails.ownerUid);
        } catch (error) {
          // Public QR page should still work even if users collection is private.
          profileDetails = null;
        }

        if (active) {
          setOwnerProfile(profileDetails);
        }
      } catch (error) {
        if (active) {
          setReviewLink(null);
          setOwnerProfile(null);
          setErrorMessage(resolveReviewPageError(error));
        }
      } finally {
        if (active) {
          setLoadingPage(false);
        }
      }
    };

    void loadReviewPage();

    return () => {
      active = false;
    };
  }, [slug]);

  const businessProfile = useMemo(() => {
    if (!reviewLink) {
      return null;
    }

    return {
      businessName: ownerProfile?.businessName || reviewLink.businessName,
      businessDescription:
        ownerProfile?.businessDescription || reviewLink.businessDescription || "",
      businessLocation: ownerProfile?.businessLocation || reviewLink.businessLocation || "",
      productList: ownerProfile?.productList || [],
    };
  }, [ownerProfile, reviewLink]);

  const generateSuggestion = async () => {
    if (!reviewLink) {
      return;
    }

    setGenerating(true);
    setErrorMessage("");
    setProviderNotice("");

    try {
      const generated = await generateAiReviewSuggestion({
        rating,
        businessProfile,
        customerName,
        extraNotes,
      });

      setReviewText(generated.text);
      setAiProvider(generated.provider);
      setProviderNotice(generated.fallbackReason || "");
    } catch (error) {
      setErrorMessage(error.message || "Unable to generate AI suggestion.");
    } finally {
      setGenerating(false);
    }
  };

  const handleCopyReview = async () => {
    if (!reviewText.trim()) {
      setErrorMessage("Please generate or write a review first.");
      return;
    }

    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(reviewText);
      } else {
        // Fallback for older browsers
        const textArea = document.createElement("textarea");
        textArea.value = reviewText;
        textArea.style.position = "fixed";
        textArea.style.left = "-999999px";
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        document.execCommand("copy");
        document.body.removeChild(textArea);
      }

      setCopied(true);
      setErrorMessage("");
      setTimeout(() => setCopied(false), 2000); // Reset after 2 seconds
    } catch (error) {
      setErrorMessage("Failed to copy review. Please copy manually.");
    }
  };

  useEffect(() => {
    if (!reviewLink) {
      return;
    }

    void generateSuggestion();
  }, [reviewLink, rating]);

  const handleSubmitReview = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setErrorMessage("");
    setStatusMessage("");

    try {
      if (!reviewText.trim()) {
        throw new Error("Please write or generate a review message.");
      }

      // Save review submission to Firebase
      await saveReviewSubmission({
        slug,
        ownerUid: reviewLink.ownerUid,
        rating,
        reviewText,
        customerName,
      });

      // Copy review text to clipboard for user convenience
      let clipboardSuccess = false;
      if (navigator?.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(reviewText);
          clipboardSuccess = true;
        } catch (clipboardError) {
          console.warn("Clipboard copy failed, trying fallback method", clipboardError);
          // Fallback: use older method
          try {
            const textArea = document.createElement("textarea");
            textArea.value = reviewText;
            textArea.style.position = "fixed";
            textArea.style.left = "-999999px";
            document.body.appendChild(textArea);
            textArea.focus();
            textArea.select();
            document.execCommand("copy");
            document.body.removeChild(textArea);
            clipboardSuccess = true;
          } catch (fallbackError) {
            console.warn("Fallback clipboard method also failed", fallbackError);
          }
        }
      }

      // Open Google Maps in new tab
      window.open(reviewLink.googleMapsUrl, "_blank", "noopener,noreferrer");

      // Show success message with instructions
      const clipboardMsg = clipboardSuccess
        ? "Your review has been copied to clipboard. "
        : "Your review has been saved. ";
      setStatusMessage(
        clipboardMsg +
        "Google Maps opened in a new tab. Click in the review text box and paste (Ctrl+V or Cmd+V) to submit your review."
      );
    } catch (error) {
      setErrorMessage(error.message || "Unable to save review.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingPage) {
    return (
      <section className="review-page-shell">
        <div className="review-card">
          <h2>Loading review page...</h2>
        </div>
      </section>
    );
  }

  if (!reviewLink) {
    return (
      <section className="review-page-shell">
        <div className="review-card">
          <h2>Review page not found</h2>
          <p>The QR code may be invalid or this link was removed.</p>
          {errorMessage && <p className="error-text">{errorMessage}</p>}
          <Link to="/" className="btn btn-outline">
            <ArrowLeft size={16} />
            Back to Home
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="review-page-shell">
      <div className="review-card">
        <Link to="/" className="back-link">
          <ArrowLeft size={16} />
          Back
        </Link>

        <p className="kicker">Leave Your Feedback</p>
        <h1>{businessProfile?.businessName || "Business"}</h1>
        <p>{businessProfile?.businessLocation || ""}</p>

        <form className="form-grid" onSubmit={handleSubmitReview}>
          <label className="span-2">
            Select Rating
            <RatingPicker rating={rating} onChange={setRating} />
          </label>

          <label>
            Your Name (optional)
            <input
              type="text"
              value={customerName}
              onChange={(event) => setCustomerName(event.target.value)}
              placeholder="Rahul"
            />
          </label>

          <label>
            Notes for AI (optional)
            <input
              type="text"
              value={extraNotes}
              onChange={(event) => setExtraNotes(event.target.value)}
              placeholder="Mention quick service and friendly staff"
            />
          </label>

          <label className="span-2">
            AI Suggested Review (editable)
            <textarea
              value={reviewText}
              onChange={(event) => setReviewText(event.target.value)}
              rows={7}
            />
          </label>

          <div className="span-2 inline-actions">
            <button
              type="button"
              className="btn btn-outline"
              onClick={generateSuggestion}
              disabled={generating}
            >
              <WandSparkles size={16} />
              {generating ? "Generating..." : "Regenerate AI Suggestion"}
            </button>

            <button
              type="button"
              className={`btn ${copied ? "btn-success" : "btn-outline"}`}
              onClick={handleCopyReview}
              disabled={!reviewText.trim()}
            >
              {copied ? (
                <>
                  <Check size={16} />
                  Copied!
                </>
              ) : (
                <>
                  <Copy size={16} />
                  Copy Review
                </>
              )}
            </button>

            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? "Saving..." : "Continue To Google Maps"}
            </button>
          </div>
        </form>

        <p className="small-note">
          Due to Google platform policies, posting is completed manually on Google Maps. Your
          text is saved and copied for convenience.
        </p>

        <p className="small-note">Suggestion provider: {aiProvider}</p>
        {providerNotice && <p className="small-note">Provider note: {providerNotice}</p>}

        <a className="btn btn-ghost" href={reviewLink.googleMapsUrl} target="_blank" rel="noreferrer">
          <ExternalLink size={14} />
          Open Google Maps Link
        </a>

        {errorMessage && <p className="error-text">{errorMessage}</p>}
        {statusMessage && <p className="success-text">{statusMessage}</p>}
      </div>
    </section>
  );
}

export default ReviewCapturePage;
