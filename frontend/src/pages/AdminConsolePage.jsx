import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { doc, setDoc } from "firebase/firestore";
import { useAuth } from "../context/AuthContext";
import { getUserProfile } from "../services/profileService";
import {
  deleteUserDataByAdmin,
  listAllContactMessages,
  getRuntimeSettings,
  listAllPayments,
  listAllReviewLinks,
  listAllSubmissions,
  listAllUsers,
  removeReviewLinkByAdmin,
  saveRuntimeSettings,
  upsertUserProfileByAdmin,
} from "../services/adminService";
import { getAiServiceHealth } from "../services/aiReviewService";
import {
  getActiveSubscriptionFromPayments,
  getRemainingDurationLabel,
} from "../services/paymentService";
import { auth, db, isFirebaseEnabled } from "../services/firebase";

function formatDate(timestamp) {
  if (!timestamp) {
    return "-";
  }

  return new Date(timestamp).toLocaleString();
}

const defaultAdminCredentials = {
  email: "",
  password: "",
};

const defaultUserForm = {
  uid: "",
  fullName: "",
  email: "",
  phoneNumber: "",
  businessName: "",
  businessDescription: "",
  businessLocation: "",
  productList: "",
  isAdmin: false,
};

const defaultRuntimeForm = {
  aiProvider: "",
  aiModel: "",
};

function toAdminUserFormValues(userItem) {
  if (!userItem) {
    return defaultUserForm;
  }

  return {
    uid: String(userItem.uid || ""),
    fullName: String(userItem.fullName || ""),
    email: String(userItem.email || ""),
    phoneNumber: String(userItem.phoneNumber || ""),
    businessName: String(userItem.businessName || ""),
    businessDescription: String(userItem.businessDescription || ""),
    businessLocation: String(userItem.businessLocation || ""),
    productList: Array.isArray(userItem.productList)
      ? userItem.productList.join(", ")
      : String(userItem.productList || ""),
    isAdmin: Boolean(userItem.isAdmin),
  };
}

function wait(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function AdminConsolePage() {
  const navigate = useNavigate();
  const { user, profile, loading, loginWithEmail, signOutUser, refreshProfile } = useAuth();

  const [credentials, setCredentials] = useState(defaultAdminCredentials);
  const [userForm, setUserForm] = useState(defaultUserForm);
  const [runtimeForm, setRuntimeForm] = useState(defaultRuntimeForm);
  const [aiHealth, setAiHealth] = useState(null);

  const [users, setUsers] = useState([]);
  const [reviewLinks, setReviewLinks] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [payments, setPayments] = useState([]);
  const [contactMessages, setContactMessages] = useState([]);

  const [loadingPanel, setLoadingPanel] = useState(false);
  const [submittingLogin, setSubmittingLogin] = useState(false);
  const [savingUser, setSavingUser] = useState(false);
  const [savingRuntime, setSavingRuntime] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [tempAdminOverride, setTempAdminOverride] = useState(false);

  const isAdmin = Boolean((user?.uid && profile?.isAdmin) || tempAdminOverride);

  const dashboardStats = useMemo(() => {
    return {
      totalUsers: users.length,
      totalReviewLinks: reviewLinks.length,
      totalSubmissions: submissions.length,
      totalReviews: reviewLinks.reduce((sum, link) => sum + (Number(link.clicks) || 0), 0),
      totalPayments: payments.length,
      totalContactMessages: contactMessages.length,
    };
  }, [
    users.length,
    reviewLinks.length,
    submissions.length,
    payments.length,
    contactMessages.length,
  ]);

  const userRows = useMemo(() => {
    const submissionCountByOwner = submissions.reduce((accumulator, item) => {
      const ownerUid = String(item.ownerUid || "");
      accumulator[ownerUid] = (accumulator[ownerUid] || 0) + 1;
      return accumulator;
    }, {});
    const clickCountByOwner = reviewLinks.reduce((accumulator, link) => {
      const ownerUid = String(link.ownerUid || "");
      accumulator[ownerUid] = (accumulator[ownerUid] || 0) + (Number(link.clicks) || 0);
      return accumulator;
    }, {});


    const paymentsByOwner = payments.reduce((accumulator, item) => {
      const ownerUid = String(item.ownerUid || "");
      if (!accumulator[ownerUid]) {
        accumulator[ownerUid] = [];
      }

      accumulator[ownerUid].push(item);
      return accumulator;
    }, {});

    return users.map((userItem) => {
      const ownerPayments = paymentsByOwner[userItem.uid] || [];
      const activeSubscription = getActiveSubscriptionFromPayments(ownerPayments);
      const latestPayment = ownerPayments
        .slice()
        .sort((firstItem, secondItem) => Number(secondItem.createdAt || 0) - Number(firstItem.createdAt || 0))[0];

      return {
        ...userItem,
        reviewCount: clickCountByOwner[userItem.uid] || 0,
        paymentCount: ownerPayments.length,
        latestPayment,
        activeSubscription,
        remainingLabel: activeSubscription
          ? getRemainingDurationLabel(activeSubscription.subscriptionEndAt)
          : "Expired",
      };
    });
  }, [payments, reviewLinks, submissions, users]);

  const loadAdminData = async () => {
    if (!isAdmin) {
      return;
    }

    setLoadingPanel(true);
    setErrorMessage("");

    try {
      const [userList, linkList, submissionList, paymentList, runtimeSettings, supportList, aiHealthStatus] = await Promise.all([
        listAllUsers(),
        listAllReviewLinks(),
        listAllSubmissions(),
        listAllPayments(),
        getRuntimeSettings(),
        listAllContactMessages(),
        getAiServiceHealth(),
      ]);

      setUsers(userList);
      setReviewLinks(linkList);
      setSubmissions(submissionList);
      setPayments(paymentList);
      setContactMessages(supportList);
      setAiHealth(aiHealthStatus);
      setRuntimeForm({
        aiProvider: runtimeSettings.aiProvider || aiHealthStatus?.provider || "",
        aiModel: runtimeSettings.aiModel || aiHealthStatus?.model || "",
      });
    } catch (error) {
      setErrorMessage(error.message || "Unable to load admin console data.");
    } finally {
      setLoadingPanel(false);
    }
  };

  useEffect(() => {
    void loadAdminData();
  }, [isAdmin]);

  const handleLogin = async (event) => {
    event.preventDefault();
    setSubmittingLogin(true);
    setErrorMessage("");
    setFeedbackMessage("");

    try {
      const nextUser = await loginWithEmail({
        email: credentials.email,
        password: credentials.password,
      });

      let nextProfile = await refreshProfile();

      // Sometimes auth state updates faster than Firestore profile hydration.
      if (!nextProfile?.isAdmin && nextUser?.uid) {
        for (let retryCount = 0; retryCount < 2; retryCount += 1) {
          await wait(350);
          const fetchedProfile = await getUserProfile(nextUser.uid);
          if (fetchedProfile) {
            nextProfile = fetchedProfile;
            break;
          }
        }
      }

      // TEMP: hardcoded admin bypass — remove once isAdmin is set in Firestore
      const isTempAdmin =
        credentials.email === "admin@gmail.com" &&
        credentials.password === "123456";

      if (!nextProfile?.isAdmin && !isTempAdmin) {
        await signOutUser();
        throw new Error("This account is not authorized for admin console.");
      }

      if (isTempAdmin && !nextProfile?.isAdmin) {
        // Persist temp admin access into the user's own Firestore profile.
        // Current rules allow owners to write their own /users/{uid} document.
        if (isFirebaseEnabled && db && nextUser?.uid) {
          await setDoc(
            doc(db, "users", nextUser.uid),
            {
              uid: nextUser.uid,
              email: credentials.email,
              isAdmin: true,
              updatedAt: Date.now(),
              createdAt: nextProfile?.createdAt || Date.now(),
            },
            { merge: true }
          );

          nextProfile = await getUserProfile(nextUser.uid);
          await refreshProfile();
        }

        // Bootstrap: set isAdmin: true in Firestore from backend when Admin SDK is configured.
        try {
          const idToken = auth?.currentUser ? await auth.currentUser.getIdToken() : null;
          if (idToken) {
            const rawBackendUrl = String(import.meta.env.VITE_BACKEND_URL || "").trim();
            const BACKEND_URL =
              window.location.protocol === "https:" && rawBackendUrl.startsWith("http://")
                ? ""
                : rawBackendUrl.replace(/\/$/, "");
            await fetch(`${BACKEND_URL}/api/admin/bootstrap`, {
              method: "POST",
              headers: { Authorization: `Bearer ${idToken}` },
            });
            await refreshProfile();
          }
        } catch (_bootstrapErr) {
          // Non-fatal — temp override is still active
        }

        setTempAdminOverride(true);
      }

      setFeedbackMessage("Admin login successful.");
    } catch (error) {
      setErrorMessage(error.message || "Unable to login as admin.");
    } finally {
      setSubmittingLogin(false);
    }
  };

  const handleLogout = async () => {
    await signOutUser();
    navigate("/", { replace: true });
  };

  const handleUserFormChange = (event) => {
    const { name, value, type, checked } = event.target;
    setUserForm((previousState) => ({
      ...previousState,
      [name]: type === "checkbox" ? checked : value,
    }));
  };

  const handleRuntimeFormChange = (event) => {
    const { name, value } = event.target;
    setRuntimeForm((previousState) => ({
      ...previousState,
      [name]: value,
    }));
  };

  const handleEditUser = (userItem) => {
    setUserForm(toAdminUserFormValues(userItem));
    setFeedbackMessage("Editing selected user. Update fields and click Save User Profile.");
    setErrorMessage("");

    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const handleSaveUser = async (event) => {
    event.preventDefault();
    setSavingUser(true);
    setErrorMessage("");
    setFeedbackMessage("");

    try {
      await upsertUserProfileByAdmin({
        uid: userForm.uid,
        profileInput: userForm,
      });

      setFeedbackMessage("User profile saved by admin.");
      setUserForm(defaultUserForm);
      await loadAdminData();
    } catch (error) {
      setErrorMessage(error.message || "Unable to save user profile.");
    } finally {
      setSavingUser(false);
    }
  };

  const handleDeleteUser = async (ownerUid) => {
    if (!ownerUid) {
      return;
    }

    const confirmDelete = window.confirm(
      `Delete user ${ownerUid} and all related review links, submissions, and payments?`
    );

    if (!confirmDelete) {
      return;
    }

    setErrorMessage("");
    setFeedbackMessage("");

    try {
      await deleteUserDataByAdmin(ownerUid);
      setFeedbackMessage("User data removed successfully.");
      await loadAdminData();
    } catch (error) {
      setErrorMessage(error.message || "Unable to remove user data.");
    }
  };

  const handleDeleteReviewLink = async (slug) => {
    if (!slug) {
      return;
    }

    const confirmDelete = window.confirm(`Delete QR code link ${slug}?`);
    if (!confirmDelete) {
      return;
    }

    setErrorMessage("");
    setFeedbackMessage("");

    try {
      await removeReviewLinkByAdmin(slug);
      setFeedbackMessage("QR code deleted successfully.");
      await loadAdminData();
    } catch (error) {
      setErrorMessage(error.message || "Unable to delete QR code.");
    }
  };

  const handleSaveRuntime = async (event) => {
    event.preventDefault();
    setSavingRuntime(true);
    setErrorMessage("");
    setFeedbackMessage("");

    try {
      await saveRuntimeSettings({
        ...runtimeForm,
        updatedBy: user?.uid,
      });
      setFeedbackMessage("Runtime API settings updated.");
    } catch (error) {
      setErrorMessage(error.message || "Unable to save runtime settings.");
    } finally {
      setSavingRuntime(false);
    }
  };

  if (loading) {
    return (
      <section className="container page-block">
        <div className="empty-state-card">
          <h2>Loading admin console...</h2>
        </div>
      </section>
    );
  }

  if (!isAdmin) {
    return (
      <section className="container page-block auth-layout">
        <article className="auth-side-card">
          <p className="kicker">Admin Console</p>
          <h1>Restricted access</h1>
          <p>Login with an account that has admin privileges (isAdmin set to true).</p>
        </article>

        <article className="auth-form-card">
          {errorMessage && <p className="error-text">{errorMessage}</p>}
          {feedbackMessage && <p className="success-text">{feedbackMessage}</p>}

          <form className="form-grid" onSubmit={handleLogin}>
            <label>
              Admin Email
              <input
                type="email"
                name="email"
                value={credentials.email}
                onChange={(event) =>
                  setCredentials((previousState) => ({
                    ...previousState,
                    email: event.target.value,
                  }))
                }
                required
              />
            </label>

            <label>
              Password
              <input
                type="password"
                name="password"
                value={credentials.password}
                onChange={(event) =>
                  setCredentials((previousState) => ({
                    ...previousState,
                    password: event.target.value,
                  }))
                }
                required
              />
            </label>

            <div className="span-2 inline-actions">
              <button type="submit" className="btn btn-primary" disabled={submittingLogin}>
                {submittingLogin ? "Verifying..." : "Login to Admin Console"}
              </button>
            </div>
          </form>
        </article>
      </section>
    );
  }

  return (
    <section className="container page-block dashboard-layout">
      <div className="dashboard-hero">
        <div>
          <p className="kicker">Admin Console</p>
          <h1>System controls and tenant management</h1>
          <p>Monitor users, review volume, subscriptions, payments, and runtime AI API settings.</p>
        </div>
        <div className="inline-actions">
          <button type="button" className="btn btn-outline" onClick={() => void loadAdminData()}>
            Refresh Data
          </button>
          <button type="button" className="btn btn-ghost" onClick={handleLogout}>
            Logout
          </button>
        </div>
      </div>

      {errorMessage && <p className="error-text">{errorMessage}</p>}
      {feedbackMessage && <p className="success-text">{feedbackMessage}</p>}

      {loadingPanel ? (
        <div className="empty-state-card">
          <h2>Loading admin data...</h2>
        </div>
      ) : (
        <div className="stack-layout">
          <article className="card-block">
            <div className="card-heading-row">
              <div>
                <p className="kicker">Overview</p>
                <h3>Global stats</h3>
              </div>
            </div>
            <div className="admin-stats-grid">
              <div className="admin-stat-tile">
                <p className="table-sub">Users</p>
                <h4>{dashboardStats.totalUsers}</h4>
              </div>
              <div className="admin-stat-tile">
                <p className="table-sub">Review Links</p>
                <h4>{dashboardStats.totalReviewLinks}</h4>
              </div>
              <div className="admin-stat-tile">
                <p className="table-sub">Total Reviews</p>
                <h4>{dashboardStats.totalReviews}</h4>
              </div>
              <div className="admin-stat-tile">
                <p className="table-sub">Payments</p>
                <h4>{dashboardStats.totalPayments}</h4>
              </div>
              <div className="admin-stat-tile">
                <p className="table-sub">Contact/Support</p>
                <h4>{dashboardStats.totalContactMessages}</h4>
              </div>
            </div>
          </article>

          <article className="card-block">
            <div className="card-heading-row">
              <div>
                <p className="kicker">Contact Inbox</p>
                <h3>Website contact and support messages</h3>
              </div>
            </div>

            {contactMessages.length === 0 ? (
              <p>No contact messages yet.</p>
            ) : (
              <div className="mini-table">
                {contactMessages.slice(0, 40).map((messageItem) => (
                  <div className="mini-table-row" key={messageItem.id}>
                    <div>
                      <p className="table-main">
                        {messageItem.subject || "No subject"} ({messageItem.inquiryType || "contact"})
                      </p>
                      <p className="table-sub">{messageItem.name || "Unknown"} | {messageItem.email || "No email"}</p>
                      {!!messageItem.phoneNumber && <p className="table-sub">Phone: {messageItem.phoneNumber}</p>}
                      <p className="table-sub">{messageItem.message || ""}</p>
                    </div>
                    <p className="table-sub">{formatDate(messageItem.createdAt)}</p>
                  </div>
                ))}
              </div>
            )}
          </article>

          <article className="card-block">
            <div className="card-heading-row">
              <div>
                <p className="kicker">Runtime API Keys</p>
                <h3>Update AI provider credentials</h3>
              </div>
            </div>
            <form className="form-grid" onSubmit={handleSaveRuntime}>
              <label>
                AI Provider
                <input
                  type="text"
                  name="aiProvider"
                  value={runtimeForm.aiProvider}
                  onChange={handleRuntimeFormChange}
                  placeholder="openai or groq"
                  required
                />
              </label>

              <label>
                AI Model
                <input
                  type="text"
                  name="aiModel"
                  value={runtimeForm.aiModel}
                  onChange={handleRuntimeFormChange}
                  placeholder="gpt-4o-mini"
                />
              </label>

              <div className="span-2">
                <div className="inline-actions" style={{ marginBottom: "0.45rem", flexWrap: "wrap" }}>
                  <span className={`health-pill ${aiHealth?.configured ? "ok" : "fail"}`}>
                    {aiHealth?.configured ? "API key configured (hidden)" : "API key missing / invalid"}
                  </span>
                  <span className={`health-pill ${aiHealth?.reachable ? "ok" : "fail"}`}>
                    Provider: {aiHealth?.provider || runtimeForm.aiProvider || "unknown"}
                  </span>
                  <span className="health-pill ok">
                    Model: {aiHealth?.model || runtimeForm.aiModel || "default"}
                  </span>
                </div>

                <p style={{ fontSize: "0.85rem", color: "var(--color-muted, #888)", margin: 0 }}>
                  AI API key is managed via <code>AI_API_KEY</code> in <code>backend/.env</code>.
                  It is intentionally hidden from the admin panel for security.
                </p>

                {aiHealth?.lastProviderError ? (
                  <p className="error-text" style={{ marginTop: "0.55rem" }}>
                    Last provider error: {aiHealth.lastProviderError}
                  </p>
                ) : (
                  <p className="small-note" style={{ marginTop: "0.55rem" }}>
                    Last successful provider call: {formatDate(aiHealth?.lastSuccessfulAt)}
                  </p>
                )}
              </div>

              <div className="span-2 inline-actions">
                <button type="submit" className="btn btn-primary" disabled={savingRuntime}>
                  {savingRuntime ? "Saving..." : "Save API Settings"}
                </button>
              </div>
            </form>
          </article>

          <article className="card-block">
            <div className="card-heading-row">
              <div>
                <p className="kicker">User Control</p>
                <h3>Add or update user profile</h3>
              </div>
            </div>
            <form className="form-grid" onSubmit={handleSaveUser}>
              <label>
                User UID
                <input
                  type="text"
                  name="uid"
                  value={userForm.uid}
                  onChange={handleUserFormChange}
                  required
                />
              </label>

              <label>
                Full Name
                <input
                  type="text"
                  name="fullName"
                  value={userForm.fullName}
                  onChange={handleUserFormChange}
                />
              </label>

              <label>
                Email
                <input
                  type="email"
                  name="email"
                  value={userForm.email}
                  onChange={handleUserFormChange}
                />
              </label>

              <label>
                Phone Number
                <input
                  type="text"
                  name="phoneNumber"
                  value={userForm.phoneNumber}
                  onChange={handleUserFormChange}
                />
              </label>

              <label>
                Business Name
                <input
                  type="text"
                  name="businessName"
                  value={userForm.businessName}
                  onChange={handleUserFormChange}
                />
              </label>

              <label className="span-2">
                Business Description
                <textarea
                  name="businessDescription"
                  value={userForm.businessDescription}
                  onChange={handleUserFormChange}
                  rows={3}
                />
              </label>

              <label>
                Business Location
                <input
                  type="text"
                  name="businessLocation"
                  value={userForm.businessLocation}
                  onChange={handleUserFormChange}
                />
              </label>

              <label>
                Product List
                <input
                  type="text"
                  name="productList"
                  value={userForm.productList}
                  onChange={handleUserFormChange}
                  placeholder="Coffee, Cakes"
                />
              </label>

              <label className="admin-checkbox">
                <input
                  type="checkbox"
                  name="isAdmin"
                  checked={userForm.isAdmin}
                  onChange={handleUserFormChange}
                />
                Grant admin access
              </label>

              <div className="span-2 inline-actions">
                <button type="submit" className="btn btn-primary" disabled={savingUser}>
                  {savingUser ? "Saving..." : "Save User Profile"}
                </button>
              </div>
            </form>
          </article>

          <article className="card-block">
            <div className="card-heading-row">
              <div>
                <p className="kicker">Users</p>
                <h3>Subscription and review insights</h3>
              </div>
            </div>
            {userRows.length === 0 ? (
              <p>No users found.</p>
            ) : (
              <div className="mini-table">
                {userRows.map((userItem) => (
                  <div className="mini-table-row admin-row" key={userItem.uid}>
                    <div>
                      <p className="table-main">{userItem.fullName || userItem.email || userItem.uid}</p>
                      <p className="table-sub">UID: {userItem.uid}</p>
                      <p className="table-sub">Reviews: {userItem.reviewCount}</p>
                      <p className="table-sub">Payments: {userItem.paymentCount}</p>
                      <p className="table-sub">
                        Remaining: {userItem.remainingLabel} | Ends: {formatDate(userItem.activeSubscription?.subscriptionEndAt)}
                      </p>
                      <p className="table-sub">
                        Last payment: {userItem.latestPayment?.planId || "-"} on {formatDate(userItem.latestPayment?.createdAt)}
                      </p>
                    </div>
                    <div>
                      <p className="table-sub">Admin: {userItem.isAdmin ? "Yes" : "No"}</p>
                      <button
                        type="button"
                        className="btn btn-small btn-ghost"
                        onClick={() => navigate(`/adminConsole/user/${userItem.uid}`)}
                      >
                        User Profile
                      </button>
                      <button
                        type="button"
                        className="btn btn-small btn-ghost"
                        onClick={() => handleEditUser(userItem)}
                      >
                        Quick Edit
                      </button>
                      <button
                        type="button"
                        className="btn btn-small btn-outline"
                        onClick={() => void handleDeleteUser(userItem.uid)}
                      >
                        Remove User
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </article>

          <article className="card-block">
            <div className="card-heading-row">
              <div>
                <p className="kicker">QR Codes</p>
                <h3>Manage generated review links</h3>
              </div>
            </div>
            {reviewLinks.length === 0 ? (
              <p>No QR links found.</p>
            ) : (
              <div className="mini-table">
                {reviewLinks.map((linkItem) => (
                  <div className="mini-table-row admin-row" key={linkItem.slug}>
                    <div>
                      <p className="table-main">{linkItem.businessName || linkItem.slug}</p>
                      <p className="table-sub">Slug: {linkItem.slug}</p>
                      <p className="table-sub">Owner: {linkItem.ownerUid || "-"}</p>
                      <p className="table-sub">Created: {formatDate(linkItem.createdAt)}</p>
                      <p className="table-sub">Views: {linkItem.clicks || 0}</p>
                    </div>
                    <div>
                      <button
                        type="button"
                        className="btn btn-small btn-outline"
                        onClick={() => void handleDeleteReviewLink(linkItem.slug)}
                      >
                        Delete QR
                      </button>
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

export default AdminConsolePage;
