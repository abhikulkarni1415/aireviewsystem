import { useEffect, useMemo, useRef, useState } from "react";
import PaymentPanel from "../components/dashboard/PaymentPanel";
import ProfilePanel from "../components/dashboard/ProfilePanel";
import QrGeneratorPanel from "../components/dashboard/QrGeneratorPanel";
import { useAuth } from "../context/AuthContext";
import {
  createReviewLink,
  deleteReviewLink,
  getReviewLinksByOwner,
  getSubmissionsByOwner,
  updateReviewLinksSubscription,
  getLowRatingFeedbackByOwner,
} from "../services/profileService";
import {
  getActiveSubscriptionFromPayments,
  getRemainingDurationLabel,
  listOwnerPayments,
  startTemporaryCheckout,
} from "../services/paymentService";

function formatDate(timestamp) {
  if (!timestamp) {
    return "-";
  }

  return new Date(timestamp).toLocaleString();
}

const REQUIRED_PROFILE_FIELDS = [
  ["fullName", "Full Name"],
  ["email", "Email"],
  ["phoneNumber", "Phone Number"],
  ["businessName", "Business Name"],
  ["businessDescription", "Business Description"],
  ["businessLocation", "Business Location"],
  ["productList", "Product List"],
];

function getMissingProfileFields(profile) {
  return REQUIRED_PROFILE_FIELDS.filter(([fieldName]) => {
    const value = profile?.[fieldName];

    if (Array.isArray(value)) {
      return value.length === 0;
    }

    return !String(value || "").trim();
  }).map(([, label]) => label);
}

function UserDashboardPage() {
  const { user, profile, refreshProfile, updateProfileDetails } = useAuth();

  const [loading, setLoading] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [creatingLink, setCreatingLink] = useState(false);
  const [processingPayment, setProcessingPayment] = useState(false);

  const [links, setLinks] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [lowRatingFeedback, setLowRatingFeedback] = useState([]);
  const [payments, setPayments] = useState([]);
  const [latestPayment, setLatestPayment] = useState(null);
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const checkoutLockRef = useRef(false);
  const checkoutLockTimeoutRef = useRef(null);

  useEffect(() => {
    const loadDashboardData = async () => {
      if (!user?.uid) {
        return;
      }

      setLoading(true);
      setFeedbackMessage("");

      try {
        const [ownerLinks, ownerSubmissions, ownerPayments, ownerFeedback] = await Promise.all([
          getReviewLinksByOwner(user.uid),
          getSubmissionsByOwner(user.uid),
          listOwnerPayments(user.uid),
          getLowRatingFeedbackByOwner(user.uid),
        ]);

        setLinks(ownerLinks);
        setSubmissions(ownerSubmissions);
        setPayments(ownerPayments);
        setLowRatingFeedback(ownerFeedback);
      } catch (error) {
        setFeedbackMessage(error.message || "Unable to load dashboard data from Firebase.");
      } finally {
        setLoading(false);
      }
    };

    void loadDashboardData();
  }, [user?.uid]);

  const averageRating = useMemo(() => {
    if (submissions.length === 0) {
      return 0;
    }

    const totalRating = submissions.reduce(
      (accumulator, reviewItem) => accumulator + Number(reviewItem.rating || 0),
      0
    );

    return (totalRating / submissions.length).toFixed(1);
  }, [submissions]);

  const activeSubscription = useMemo(() => {
    const subscription = getActiveSubscriptionFromPayments(payments);
    if (!subscription) {
      return null;
    }

    return {
      ...subscription,
      remainingLabel: getRemainingDurationLabel(subscription.subscriptionEndAt),
    };
  }, [payments]);

  const missingProfileFields = useMemo(() => getMissingProfileFields(profile), [profile]);

  const handleProfileSave = async (profileInput) => {
    setSavingProfile(true);
    setFeedbackMessage("");

    try {
      await updateProfileDetails(profileInput);
      await refreshProfile();
      setFeedbackMessage("Profile details saved.");
    } catch (error) {
      setFeedbackMessage(error.message || "Unable to save profile.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleCreateLink = async (googleMapsUrl, confirmedPlaceId = "", resolvedBusinessName = "", resolvedLocation = "") => {
    if (!user?.uid) {
      throw new Error("No user session found.");
    }

    if (missingProfileFields.length > 0) {
      throw new Error(
        `Complete your profile before generating a QR code. Missing: ${missingProfileFields.join(", ")}.`
      );
    }

    setCreatingLink(true);

    try {
      const subscription = getActiveSubscriptionFromPayments(payments);
      if (!subscription) {
        throw new Error("No active subscription found. Please purchase a plan first.");
      }

      // Delete all existing QR links — user can only have one at a time.
      await Promise.all(links.map((link) => deleteReviewLink(link.slug)));

      const reviewLink = await createReviewLink({
        ownerUid: user.uid,
        businessName: resolvedBusinessName || profile?.businessName || "My Business",
        businessDescription: profile?.businessDescription || "",
        businessLocation: resolvedLocation || profile?.businessLocation || "",
        productList: profile?.productList || [],
        googleMapsUrl,
        preResolvedPlaceId: confirmedPlaceId,
        manualPlaceId: confirmedPlaceId,
        planId: subscription.planId,
        durationMonths: subscription.durationMonths,
        subscriptionStartAt: subscription.subscriptionStartAt,
        subscriptionEndAt: subscription.subscriptionEndAt,
      });

      const ownerLinks = await getReviewLinksByOwner(user.uid);
      setLinks(ownerLinks);
      setFeedbackMessage("QR link generated successfully.");
      return reviewLink;
    } finally {
      setCreatingLink(false);
    }
  };

  const handleStartCheckout = async (plan) => {
    if (checkoutLockRef.current) {
      setFeedbackMessage("Checkout is already in progress. Please complete or close the payment popup.");
      return;
    }

    if (!user?.uid) {
      setFeedbackMessage("Your session is not ready yet. Please sign in again and retry checkout.");
      return;
    }

    checkoutLockRef.current = true;
    if (checkoutLockTimeoutRef.current) {
      window.clearTimeout(checkoutLockTimeoutRef.current);
    }
    checkoutLockTimeoutRef.current = window.setTimeout(() => {
      checkoutLockRef.current = false;
      setProcessingPayment(false);
      setFeedbackMessage("Checkout timed out. Please try again.");
    }, 2 * 60 * 1000);

    setProcessingPayment(true);
    setFeedbackMessage("");

    try {
      const payment = await startTemporaryCheckout({
        ownerUid: user.uid,
        planId: plan.id,
        amountInr: plan.amountInr,
        durationMonths: plan.durationMonths,
      });

      setLatestPayment(payment);
      const ownerPayments = await listOwnerPayments(user.uid);
      setPayments(ownerPayments);

      // Update existing QR links so they work with the renewed subscription.
      const newSubscription = getActiveSubscriptionFromPayments(ownerPayments);
      if (newSubscription) {
        await updateReviewLinksSubscription(user.uid, {
          subscriptionStartAt: newSubscription.subscriptionStartAt,
          subscriptionEndAt: newSubscription.subscriptionEndAt,
          planId: newSubscription.planId,
          durationMonths: newSubscription.durationMonths,
        });
        const ownerLinks = await getReviewLinksByOwner(user.uid);
        setLinks(ownerLinks);
      }

      setFeedbackMessage("Subscription activated successfully. Your existing QR codes are now active.");
    } catch (error) {
      setFeedbackMessage(error.message || "Unable to start checkout.");
    } finally {
      if (checkoutLockTimeoutRef.current) {
        window.clearTimeout(checkoutLockTimeoutRef.current);
        checkoutLockTimeoutRef.current = null;
      }
      checkoutLockRef.current = false;
      setProcessingPayment(false);
    }
  };

  useEffect(() => {
    return () => {
      if (checkoutLockTimeoutRef.current) {
        window.clearTimeout(checkoutLockTimeoutRef.current);
      }
    };
  }, []);

  return (
    <section className="container page-block dashboard-layout">
      <div className="dashboard-hero">
        <div>
          <p className="kicker">Your Dashboard</p>
          <h1>Welcome back, {profile?.fullName || user?.displayName || "Owner"}</h1>
          <p>
            Manage your profile, create QR links, and watch your reviews come in.
          </p>
          {activeSubscription ? (
            <p className="small-note">
              Active subscription: {activeSubscription.planId} | Remaining: {activeSubscription.remainingLabel}
            </p>
          ) : (
            <p className="small-note">No active subscription. Buy a plan to enable QR links.</p>
          )}
        </div>
      </div>

      {feedbackMessage && <p className="feedback-text">{feedbackMessage}</p>}

      {loading ? (
        <div className="empty-state-card">
          <h2>Loading dashboard...</h2>
          <p>Please wait while we load your business data.</p>
        </div>
      ) : (
        <div className="stack-layout">
          <ProfilePanel
            profile={profile}
            user={user}
            onSave={handleProfileSave}
            saving={savingProfile}
          />

          <QrGeneratorPanel
            profile={profile}
            links={links}
            onCreateLink={handleCreateLink}
            creating={creatingLink}
            subscriptionSummary={activeSubscription}
            missingProfileFields={missingProfileFields}
          />

          <PaymentPanel
            onStartCheckout={handleStartCheckout}
            latestPayment={latestPayment}
            processing={processingPayment}
          />

          <article className="card-block">
            <div className="card-heading-row">
              <div>
                <p className="kicker">Review Activity</p>
                <h3>Recent submission history</h3>
              </div>
            </div>

            {submissions.length === 0 ? (
              <p>No submissions yet. Share your QR code to start collecting reviews.</p>
            ) : (
              <div className="mini-table">
                {submissions.slice(0, 8).map((submission) => (
                  <div className="mini-table-row" key={submission.id}>
                    <div>
                      <p className="table-main">{submission.customerName || "Anonymous Customer"}</p>
                      <p className="table-sub">Rating: {submission.rating}/5</p>
                    </div>
                    <p className="table-sub">{formatDate(submission.createdAt)}</p>
                  </div>
                ))}
              </div>
            )}
          </article>

          {lowRatingFeedback.length > 0 && (
            <article className="card-block">
              <div className="card-heading-row">
                <div>
                  <p className="kicker">Low Rating Feedback</p>
                  <h3>Customer feedback (ratings 1-2)</h3>
                </div>
              </div>

              <div className="mini-table">
                {lowRatingFeedback.slice(0, 8).map((feedback) => (
                  <div className="mini-table-row" key={feedback.id}>
                    <div>
                      <p className="table-main">{feedback.customerName || "Anonymous Customer"}</p>
                      <p className="table-sub">Rating: {feedback.rating}/5</p>
                      <p className="table-sub feedback-review-text">
                        {feedback.reviewText || "No review text provided."}
                      </p>
                    </div>
                    <p className="table-sub">{formatDate(feedback.createdAt)}</p>
                  </div>
                ))}
              </div>
            </article>
          )}

          <article className="card-block">
            <div className="card-heading-row">
              <div>
                <p className="kicker">Payment Logs</p>
                <h3>Recent temporary checkouts</h3>
              </div>
            </div>

            {payments.length === 0 ? (
              <p>No payment logs yet.</p>
            ) : (
              <div className="mini-table">
                {payments.slice(0, 6).map((paymentItem) => (
                  <div className="mini-table-row" key={paymentItem.id}>
                    <div>
                      <p className="table-main">{paymentItem.planId}</p>
                      <p className="table-sub">Status: {paymentItem.status}</p>
                    </div>
                    <div>
                      <p className="table-sub">Ends: {formatDate(paymentItem.subscriptionEndAt)}</p>
                      <p className="table-sub">{formatDate(paymentItem.createdAt)}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </article>
        </div>
      )}
    </section>
  );
}

export default UserDashboardPage;
