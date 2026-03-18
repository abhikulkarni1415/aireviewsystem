import { useEffect, useMemo, useState } from "react";
import PaymentPanel from "../components/dashboard/PaymentPanel";
import ProfilePanel from "../components/dashboard/ProfilePanel";
import QrGeneratorPanel from "../components/dashboard/QrGeneratorPanel";
import { useAuth } from "../context/AuthContext";
import {
  createReviewLink,
  getReviewLinksByOwner,
  getSubmissionsByOwner,
} from "../services/profileService";
import { listOwnerPayments, startTemporaryCheckout } from "../services/paymentService";

function formatDate(timestamp) {
  if (!timestamp) {
    return "-";
  }

  return new Date(timestamp).toLocaleString();
}

function UserDashboardPage() {
  const { user, profile, refreshProfile, updateProfileDetails } = useAuth();

  const [loading, setLoading] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [creatingLink, setCreatingLink] = useState(false);
  const [processingPayment, setProcessingPayment] = useState(false);

  const [links, setLinks] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [payments, setPayments] = useState([]);
  const [latestPayment, setLatestPayment] = useState(null);
  const [feedbackMessage, setFeedbackMessage] = useState("");

  useEffect(() => {
    const loadDashboardData = async () => {
      if (!user?.uid) {
        return;
      }

      setLoading(true);
      setFeedbackMessage("");

      try {
        const [ownerLinks, ownerSubmissions, ownerPayments] = await Promise.all([
          getReviewLinksByOwner(user.uid),
          getSubmissionsByOwner(user.uid),
          listOwnerPayments(user.uid),
        ]);

        setLinks(ownerLinks);
        setSubmissions(ownerSubmissions);
        setPayments(ownerPayments);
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

  const handleCreateLink = async (googleMapsUrl) => {
    if (!user?.uid) {
      throw new Error("No user session found.");
    }

    setCreatingLink(true);

    try {
      const reviewLink = await createReviewLink({
        ownerUid: user.uid,
        businessName: profile?.businessName || "My Business",
        businessDescription: profile?.businessDescription || "",
        businessLocation: profile?.businessLocation || "",
        productList: profile?.productList || [],
        googleMapsUrl,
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
    if (!user?.uid) {
      return;
    }

    setProcessingPayment(true);
    setFeedbackMessage("");

    try {
      const payment = await startTemporaryCheckout({
        ownerUid: user.uid,
        planId: plan.id,
        amountInr: plan.amountInr,
      });

      setLatestPayment(payment);
      const ownerPayments = await listOwnerPayments(user.uid);
      setPayments(ownerPayments);
      setFeedbackMessage("Temporary checkout initialized.");
    } catch (error) {
      setFeedbackMessage(error.message || "Unable to start checkout.");
    } finally {
      setProcessingPayment(false);
    }
  };

  return (
    <section className="container page-block dashboard-layout">
      <div className="dashboard-hero">
        <div>
          <p className="kicker">User Dashboard</p>
          <h1>Welcome, {profile?.fullName || user?.displayName || "Owner"}</h1>
          <p>
            Manage profile, create Google Maps review QR links, and track AI-assisted review
            submissions.
          </p>
        </div>

        <div className="dashboard-stats">
          <article>
            <p>Total QR Links</p>
            <h3>{links.length}</h3>
          </article>
          <article>
            <p>Review Submissions</p>
            <h3>{submissions.length}</h3>
          </article>
          <article>
            <p>Avg. Selected Rating</p>
            <h3>{averageRating || "0.0"}</h3>
          </article>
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
                    <p className="table-sub">{formatDate(paymentItem.createdAt)}</p>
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
