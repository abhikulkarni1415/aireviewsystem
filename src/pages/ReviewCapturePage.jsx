import { ArrowLeft, ExternalLink, WandSparkles, Copy, Check } from "lucide-react";
import { useEffect, useState } from "react";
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

  const [customerName] = useState("");
  const [rating, setRating] = useState(5);
  const [extraNotes, setExtraNotes] = useState("");
  const [reviewText, setReviewText] = useState("");
  const [copied, setCopied] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [statusMessage, setStatusMessage] = useState("");

  // Load review page data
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
          // Keep page usable
        }

        let profileDetails = null;
        try {
          profileDetails = await getUserProfile(linkDetails.ownerUid);
        } catch (error) {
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

  // Generate an initial suggestion once the page data is loaded.
  useEffect(() => {
    if (!loadingPage && reviewLink && !reviewText) {
      void generateReview(rating);
    }
  }, [loadingPage, reviewLink]);

  const businessProfile = {
    businessName: ownerProfile?.businessName || reviewLink?.businessName || "Business",
    businessDescription:
      ownerProfile?.businessDescription || reviewLink?.businessDescription || "",
    businessLocation: ownerProfile?.businessLocation || reviewLink?.businessLocation || "",
    productList: ownerProfile?.productList || [],
  };

  const generateReview = async (ratingValue = rating) => {
    setGenerating(true);
    setErrorMessage("");

    try {
      const generated = await generateAiReviewSuggestion({
        rating: ratingValue,
        businessProfile,
        customerName,
        extraNotes,
      });

      setReviewText(generated.text);
    } catch (error) {
      setErrorMessage(error.message || "Unable to generate review. Please try again.");
    } finally {
      setGenerating(false);
    }
  };

  const handleCopyReview = async () => {
    if (!reviewText.trim()) {
      setErrorMessage("No review to copy.");
      return;
    }

    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(reviewText);
      } else {
        // Fallback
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
      setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      setErrorMessage("Failed to copy.");
    }
  };

  const handleSubmitReview = async () => {
    if (!reviewText.trim()) {
      setErrorMessage("Please add a review first.");
      return;
    }

    setSubmitting(true);
    setErrorMessage("");
    setStatusMessage("");

    try {
      // Save to database
      await saveReviewSubmission({
        slug,
        ownerUid: reviewLink.ownerUid,
        rating,
        reviewText,
        customerName,
      });

      // Copy to clipboard
      try {
        if (navigator?.clipboard?.writeText) {
          await navigator.clipboard.writeText(reviewText);
        }
      } catch (clipboardError) {
        console.warn("Could not copy to clipboard");
      }

      // Open Google Maps
      window.open(reviewLink.googleMapsUrl, "_blank", "noopener,noreferrer");
      setStatusMessage(
        "Review copied to clipboard. Google Maps opened in a new tab. Paste and submit there."
      );
    } catch (error) {
      setErrorMessage(error.message || "Could not save review.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingPage) {
    return (
      <section className="review-page-shell">
        <div className="review-card">
          <h2>Loading...</h2>
        </div>
      </section>
    );
  }

  // Error state
  if (!reviewLink) {
    return (
      <section className="review-page-shell">
        <div className="review-card">
          <h2>Link not found</h2>
          <p>This review link may have been removed or is incorrect.</p>
          {errorMessage && <p className="error-text">{errorMessage}</p>}
          <Link to="/" className="btn btn-outline">
            <ArrowLeft size={16} />
            Back to Home
          </Link>
        </div>
      </section>
    );
  }

  // Rating and review
  return (
    <section className="review-page-shell">
      <div className="review-card">
        <Link to="/" className="back-link">
          <ArrowLeft size={16} />
          Back
        </Link>

        <p className="kicker">Leave Your Feedback</p>
        <h1>{businessProfile.businessName}</h1>

        <div className="review-form">
          <div className="form-group">
            <label className="form-label">Your Rating</label>
            <RatingPicker
              rating={rating}
              onChange={(value) => {
                setRating(value);
                void generateReview(value);
              }}
            />
          </div>

          <div className="form-group">
            <label className="form-label">
              Anything else we should know? (optional)
            </label>
            <input
              type="text"
              placeholder="e.g., Quick service, friendly staff, great quality"
              value={extraNotes}
              onChange={(e) => setExtraNotes(e.target.value)}
              className="form-input"
            />
          </div>

          <div className="form-group">
            <label className="form-label">Your Review</label>
            <textarea
              value={reviewText}
              onChange={(e) => setReviewText(e.target.value)}
              rows={5}
              className="form-textarea"
              placeholder="Your review will appear here"
            />
          </div>

          {reviewText && (
            <p className="review-hint">
              Feel free to edit this before submitting. Make sure it sounds like you!
            </p>
          )}

          <div className="action-buttons">
            <button
              className="btn btn-outline"
              onClick={generateReview}
              disabled={generating}
            >
              <WandSparkles size={16} />
              {generating ? "Generating..." : "Generate with AI"}
            </button>

            <button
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

            <button
              className="btn btn-primary"
              onClick={handleSubmitReview}
              disabled={submitting || !reviewText.trim()}
            >
              {submitting ? "Submitting..." : "Submit to Google Maps"}
              <ExternalLink size={16} />
            </button>
          </div>

          <p className="form-info">
            Your review will be copied to your clipboard & Google Maps will open. Paste it there to submit.
          </p>

        </div>

        {errorMessage && <p className="error-text">{errorMessage}</p>}
        {statusMessage && <p className="success-text">{statusMessage}</p>}
      </div>
    </section>
  );
}

export default ReviewCapturePage;
