import { ArrowLeft, ExternalLink, WandSparkles, Copy, Check } from "lucide-react";
import { useEffect, useState, useRef } from "react";
import { Link, useParams } from "react-router-dom";
import RatingPicker from "../components/review/RatingPicker";
import { generateAiReviewSuggestion } from "../services/aiReviewService";
import {
  getReviewLinkBySlug,
  getUserProfile,
  incrementReviewLinkClick,
  isReviewLinkExpired,
  saveLowRatingFeedback,
} from "../services/profileService";

const TEMP_GOOGLE_REVIEW_URL =
  "https://search.google.com/local/writereview?placeid=ChIJN7bAVoGjxTsRIdxg9oYKieg";
const AI_REVIEW_BATCH_SIZE = 3;
const AI_REVIEW_MAX_ATTEMPTS = 18;
const REVIEW_STYLE_HINTS = [
  "friendly and warm",
  "short and casual",
  "natural and slightly imperfect",
  "local-customer tone",
  "simple spoken English",
  "real-life wording",
];

function extractPlaceIdFromText(value) {
  const match = String(value || "").match(/ChI[A-Za-z0-9_-]{8,}/);
  return match ? match[0] : "";
}

function resolveGoogleWriteReviewUrl(reviewLink) {
  const explicitWriteUrl = String(reviewLink?.googleReviewWriteUrl || "").trim();
  if (explicitWriteUrl) {
    return explicitWriteUrl;
  }

  const placeId =
    String(reviewLink?.googlePlaceId || "").trim() ||
    extractPlaceIdFromText(reviewLink?.googleMapsUrl);

  if (placeId) {
    return `https://search.google.com/local/writereview?placeid=${encodeURIComponent(placeId)}`;
  }

  return String(reviewLink?.googleMapsUrl || "").trim() || TEMP_GOOGLE_REVIEW_URL;
}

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

function formatDate(timestamp) {
  if (!timestamp) {
    return "-";
  }

  return new Date(timestamp).toLocaleString();
}

function normalizeReviewDraft(text) {
  return String(text || "").replace(/\s+/g, " ").trim();
}

function ReviewCapturePage() {
  const { slug } = useParams();

  const [loadingPage, setLoadingPage] = useState(true);
  const [reviewLink, setReviewLink] = useState(null);
  const [ownerProfile, setOwnerProfile] = useState(null);
  const [linkExpired, setLinkExpired] = useState(false);

  const [customerName] = useState("");
  const [rating, setRating] = useState(5);
  const [extraNotes, setExtraNotes] = useState("");
  const [reviewText, setReviewText] = useState("");
  const [reviewOptions, setReviewOptions] = useState([]);
  const [selectedReviewOption, setSelectedReviewOption] = useState(-1);
  const [copied, setCopied] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
   const [feedbackSubmitted, setFeedbackSubmitted] = useState(false);
  const generationRequestRef = useRef(0);

    // Debounce timer ref for auto-regenerating review after user stops typing in extraNotes
    const debounceTimerRef = useRef(null);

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
          setLinkExpired(isReviewLinkExpired(linkDetails));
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
          setLinkExpired(false);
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

  useEffect(() => {
    setExtraNotes("");
    setReviewText("");
    setReviewOptions([]);
    setSelectedReviewOption(-1);
    setCopied(false);
    setStatusMessage("");
    setErrorMessage("");
    setFeedbackSubmitted(false);
  }, [slug]);

  // Generate an initial suggestion once the page data is loaded.
  useEffect(() => {
    if (!loadingPage && reviewLink && !reviewText && !linkExpired) {
      void generateReview(rating);
    }
  }, [loadingPage, reviewLink, linkExpired, reviewText, rating]);

  // Cleanup debounce timer on unmount
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const businessProfile = {
    businessName: ownerProfile?.businessName || reviewLink?.businessName || "Business",
    businessDescription:
      ownerProfile?.businessDescription || reviewLink?.businessDescription || "",
    businessLocation: ownerProfile?.businessLocation || reviewLink?.businessLocation || "",
    productList: ownerProfile?.productList || [],
  };

  const generateReview = async (ratingValue = rating, notesOverride = null) => {
    const requestId = generationRequestRef.current + 1;
    generationRequestRef.current = requestId;
    setGenerating(true);
    setErrorMessage("");
    setStatusMessage("");

    try {
      const notesForGeneration = notesOverride ?? extraNotes;
      const uniqueDrafts = [];
      const previousOptionsSet = new Set(
        (reviewOptions || []).map((draft) => normalizeReviewDraft(draft)).filter(Boolean)
      );
      const batchToken = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      for (let attempt = 0; attempt < AI_REVIEW_MAX_ATTEMPTS; attempt += 1) {
        if (uniqueDrafts.length >= AI_REVIEW_BATCH_SIZE) {
          break;
        }

        const styleHint = REVIEW_STYLE_HINTS[attempt % REVIEW_STYLE_HINTS.length];

        const generated = await generateAiReviewSuggestion({
          rating: ratingValue,
          businessProfile,
          customerName,
          extraNotes: notesForGeneration,
          contextKey: slug,
          variationHint: `Batch ${batchToken}, option ${attempt + 1}, style ${styleHint}`,
        });
        const normalizedDraft = normalizeReviewDraft(generated?.text);

        if (
          normalizedDraft &&
          !uniqueDrafts.includes(normalizedDraft) &&
          !previousOptionsSet.has(normalizedDraft)
        ) {
          uniqueDrafts.push(normalizedDraft);
        }
      }

      if (generationRequestRef.current !== requestId) {
        return;
      }

      if (!uniqueDrafts.length) {
        throw new Error("Unable to generate review. Please try again.");
      }

      if (uniqueDrafts.length < AI_REVIEW_BATCH_SIZE) {
        for (let attempt = 0; attempt < AI_REVIEW_MAX_ATTEMPTS; attempt += 1) {
          if (uniqueDrafts.length >= AI_REVIEW_BATCH_SIZE) {
            break;
          }

          const styleHint = REVIEW_STYLE_HINTS[(attempt + 2) % REVIEW_STYLE_HINTS.length];
          const generated = await generateAiReviewSuggestion({
            rating: ratingValue,
            businessProfile,
            customerName,
            extraNotes: notesForGeneration,
            contextKey: slug,
            variationHint: `Backup ${batchToken}, option ${attempt + 1}, style ${styleHint}`,
          });
          const normalizedDraft = normalizeReviewDraft(generated?.text);

          if (normalizedDraft && !uniqueDrafts.includes(normalizedDraft)) {
            uniqueDrafts.push(normalizedDraft);
          }
        }
      }

      if (uniqueDrafts.length < AI_REVIEW_BATCH_SIZE) {
        throw new Error("Could not generate 3 fresh review options. Please try again.");
      }

      const nextOptions = uniqueDrafts.slice(0, AI_REVIEW_BATCH_SIZE);
      setReviewOptions(nextOptions);
      setSelectedReviewOption(0);
      setReviewText(nextOptions[0]);
      setStatusMessage("Generated 3 AI review options. Select one and edit if needed.");
    } catch (error) {
      setErrorMessage(error.message || "Unable to generate review. Please try again.");
    } finally {
      if (generationRequestRef.current === requestId) {
        setGenerating(false);
      }
    }
  };

  const handleSelectReviewOption = (draft, index) => {
    setSelectedReviewOption(index);
    setReviewText(draft);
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

  const handleOpenGoogleReview = async () => {
    if (!reviewText.trim()) {
      setErrorMessage("Please add a review first.");
      return;
    }

    // Check rating - if less than or equal to 3, save as feedback instead
    if (rating <= 3) {
      setErrorMessage("");
      setStatusMessage("");
      setSubmitting(true);

      try {
        await saveLowRatingFeedback({
          slug,
          ownerUid: reviewLink.ownerUid,
          rating,
          reviewText,
          extraNotes,
        });

        setFeedbackSubmitted(true);
        setStatusMessage(
          "We appreciate you taking the time to share your feedback. We sincerely apologize for any inconvenience you experienced. Your valuable input helps us improve our services, and we commit to addressing your concerns. We will work diligently to ensure a better experience for you in the future."
        );
      } catch (error) {
        setErrorMessage(error.message || "Unable to save your feedback. Please try again.");
      } finally {
        setSubmitting(false);
      }

      return;
    }

    setErrorMessage("");
    setStatusMessage("");

    try {
      // Copy to clipboard
      try {
        if (navigator?.clipboard?.writeText) {
          await navigator.clipboard.writeText(reviewText);
        }
      } catch (clipboardError) {
        console.warn("Could not copy to clipboard");
      }

      const targetReviewUrl = resolveGoogleWriteReviewUrl(reviewLink);
      window.open(targetReviewUrl, "_blank", "noopener,noreferrer");
      try {
        await incrementReviewLinkClick(slug);
      } catch {
        // Non-fatal — keep page usable
      }

      setStatusMessage(
        "Review copied. Google review page opened. Paste the copied review in the input box and submit."
      );
    } catch (error) {
      setErrorMessage(error.message || "Could not open Google review page.");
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

  if (linkExpired) {
    return (
      <section className="review-page-shell">
        <div className="review-card">
          <h2>Subscription Expired</h2>
          <p>This QR review link is no longer active because the subscription period has ended.</p>
          <p className="small-note">Expired at: {formatDate(reviewLink.subscriptionEndAt)}</p>
          <Link to="/" className="btn btn-outline">
            <ArrowLeft size={16} />
            Back to Home
          </Link>
        </div>
      </section>
    );
  }

  if (feedbackSubmitted) {
    return (
      <section className="review-page-shell">
        <div className="review-card">
          <h2>Thank you for submitting your review</h2>
          <p className="success-text">{statusMessage}</p>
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
              onChange={(e) => {
                const newValue = e.target.value;
                setExtraNotes(newValue);

                // Clear previous debounce timer
                if (debounceTimerRef.current) {
                  clearTimeout(debounceTimerRef.current);
                }

                // Set new debounce timer (700ms after typing stops)
                debounceTimerRef.current = setTimeout(() => {
                  void generateReview(rating, newValue);
                  debounceTimerRef.current = null;
                }, 700);
              }}
              className="form-input"
            />
          </div>

          <div className="form-group">
            <label className="form-label">AI Review Options</label>
            {reviewOptions.length ? (
              <div className="review-options-grid">
                {reviewOptions.map((draft, index) => (
                  <button
                    key={`${index}-${draft.slice(0, 24)}`}
                    type="button"
                    className={
                      selectedReviewOption === index
                        ? "review-option-chip review-option-chip-active"
                        : "review-option-chip"
                    }
                    onClick={() => handleSelectReviewOption(draft, index)}
                  >
                    Option {index + 1}: {draft}
                  </button>
                ))}
              </div>
            ) : (
              <p className="small-note">No AI options yet. Click Generate with AI to create 3 drafts.</p>
            )}
          </div>

          <div className="form-group">
            <label className="form-label">Review Preview</label>
            <textarea
              value={reviewText}
              onChange={(e) => setReviewText(e.target.value)}
              rows={5}
              className="form-textarea"
              placeholder="Final review preview will appear here"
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
              disabled={generating || feedbackSubmitted}
            >
              <WandSparkles size={16} />
              {generating ? "Generating..." : "Generate Review Suggestions"}
            </button>

            {/*
            <button
              className={`btn ${copied ? "btn-success" : "btn-outline"}`}
              onClick={handleCopyReview}
              disabled={!reviewText.trim() || feedbackSubmitted}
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
            */}

            <button
              className="btn btn-primary"
              onClick={handleOpenGoogleReview}
              disabled={!reviewText.trim() || submitting || feedbackSubmitted}
            >
              {submitting ? "Submitting..." : rating <= 3 ? "Submit Feedback" : "Open Google Review"}
              {rating > 3 && <ExternalLink size={16} />}
            </button>
          </div>

          <p className="form-info">
            {rating <= 3
              ? "Your feedback will be saved securely. We take all feedback seriously and use it to improve."
              : "Your review will be copied to your clipboard and the Google review page will open. Click the comment box and paste."}
          </p>

        </div>

        {errorMessage && <p className="error-text">{errorMessage}</p>}
        {statusMessage && <p className="success-text">{statusMessage}</p>}

        <p className="review-powered-by small-note">
          Powered by <a href="https://wordonmap.com" target="_blank" rel="noreferrer">WordOnMap</a>
        </p>
      </div>
    </section>
  );
}

export default ReviewCapturePage;
