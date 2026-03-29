import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { getUserProfile } from "../services/profileService";
import {
  deleteUserDataByAdmin,
  listAllPayments,
  listAllReviewLinks,
  listAllSubmissions,
  removeReviewLinkByAdmin,
  upsertUserProfileByAdmin,
} from "../services/adminService";

function formatDate(timestamp) {
  if (!timestamp) {
    return "-";
  }

  return new Date(timestamp).toLocaleString();
}

function toFormValues(profile) {
  return {
    uid: String(profile?.uid || ""),
    fullName: String(profile?.fullName || ""),
    email: String(profile?.email || ""),
    phoneNumber: String(profile?.phoneNumber || ""),
    businessName: String(profile?.businessName || ""),
    businessDescription: String(profile?.businessDescription || ""),
    businessLocation: String(profile?.businessLocation || ""),
    productList: Array.isArray(profile?.productList)
      ? profile.productList.join(", ")
      : String(profile?.productList || ""),
    isAdmin: Boolean(profile?.isAdmin),
  };
}

function extractPlaceIdFromText(value) {
  const match = String(value || "").match(/ChI[A-Za-z0-9_-]{8,}/);
  return match ? match[0] : "";
}

function getPlaceIdForDisplay(linkItem) {
  return String(linkItem?.googlePlaceId || "").trim() || extractPlaceIdFromText(linkItem?.googleMapsUrl);
}

function AdminUserProfilePage() {
  const { uid = "" } = useParams();
  const navigate = useNavigate();
  const { user, profile, loading } = useAuth();

  const [loadingData, setLoadingData] = useState(true);
  const [savingUser, setSavingUser] = useState(false);
  const [deletingUser, setDeletingUser] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  const [userProfile, setUserProfile] = useState(null);
  const [userReviewLinks, setUserReviewLinks] = useState([]);
  const [submissionsCount, setSubmissionsCount] = useState(0);
  const [paymentsCount, setPaymentsCount] = useState(0);

  const [formValues, setFormValues] = useState(toFormValues(null));

  const isAdmin = Boolean(user?.uid && profile?.isAdmin);

  const uniquePlaceIds = useMemo(() => {
    const placeIdSet = new Set();
    userReviewLinks.forEach((linkItem) => {
      const placeId = getPlaceIdForDisplay(linkItem);
      if (placeId) {
        placeIdSet.add(placeId);
      }
    });
    return Array.from(placeIdSet);
  }, [userReviewLinks]);

  const loadUserData = async () => {
    if (!isAdmin || !uid) {
      return;
    }

    setLoadingData(true);
    setErrorMessage("");
    setFeedbackMessage("");

    try {
      const [profileData, reviewLinks, submissions, payments] = await Promise.all([
        getUserProfile(uid),
        listAllReviewLinks(),
        listAllSubmissions(),
        listAllPayments(),
      ]);

      const ownedLinks = reviewLinks.filter((item) => String(item.ownerUid || "") === uid);
      const ownedSubmissions = submissions.filter((item) => String(item.ownerUid || "") === uid);
      const ownedPayments = payments.filter((item) => String(item.ownerUid || "") === uid);

      setUserProfile(profileData);
      setFormValues(toFormValues(profileData));
      setUserReviewLinks(ownedLinks);
      setSubmissionsCount(ownedSubmissions.length);
      setPaymentsCount(ownedPayments.length);
    } catch (error) {
      setErrorMessage(error.message || "Unable to load user profile data.");
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    void loadUserData();
  }, [isAdmin, uid]);

  const handleFormChange = (event) => {
    const { name, value, type, checked } = event.target;
    setFormValues((previousState) => ({
      ...previousState,
      [name]: type === "checkbox" ? checked : value,
    }));
  };

  const handleSaveUser = async (event) => {
    event.preventDefault();
    setSavingUser(true);
    setErrorMessage("");
    setFeedbackMessage("");

    try {
      await upsertUserProfileByAdmin({
        uid,
        profileInput: formValues,
      });

      setFeedbackMessage("User profile updated successfully.");
      await loadUserData();
    } catch (error) {
      setErrorMessage(error.message || "Unable to update user profile.");
    } finally {
      setSavingUser(false);
    }
  };

  const handleDeleteUser = async () => {
    const confirmDelete = window.confirm(
      `Delete user ${uid} and all related review links, submissions, and payments?`
    );

    if (!confirmDelete) {
      return;
    }

    setDeletingUser(true);
    setErrorMessage("");
    setFeedbackMessage("");

    try {
      await deleteUserDataByAdmin(uid);
      navigate("/adminConsole", { replace: true });
    } catch (error) {
      setErrorMessage(error.message || "Unable to delete user.");
    } finally {
      setDeletingUser(false);
    }
  };

  const handleDeleteReviewLink = async (slug) => {
    const confirmDelete = window.confirm(`Delete QR code link ${slug}?`);
    if (!confirmDelete) {
      return;
    }

    setErrorMessage("");
    setFeedbackMessage("");

    try {
      await removeReviewLinkByAdmin(slug);
      setFeedbackMessage("QR code deleted successfully.");
      await loadUserData();
    } catch (error) {
      setErrorMessage(error.message || "Unable to delete QR code.");
    }
  };

  if (loading) {
    return (
      <section className="container page-block">
        <div className="empty-state-card">
          <h2>Loading user profile...</h2>
        </div>
      </section>
    );
  }

  if (!isAdmin) {
    return (
      <section className="container page-block">
        <div className="empty-state-card">
          <h2>Admin access required</h2>
          <p>You are not authorized to view this page.</p>
          <Link to="/adminConsole" className="btn btn-outline">
            <ArrowLeft size={14} />
            Back to Admin Console
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="container page-block dashboard-layout">
      <div className="dashboard-hero">
        <div>
          <p className="kicker">Admin User Profile</p>
          <h1>{userProfile?.businessName || userProfile?.fullName || uid}</h1>
          <p>Manage user profile, delete user data, and review Place IDs for generated QR links.</p>
        </div>
        <div className="inline-actions">
          <Link to="/adminConsole" className="btn btn-outline">
            <ArrowLeft size={14} />
            Back to Admin Console
          </Link>
        </div>
      </div>

      {errorMessage && <p className="error-text">{errorMessage}</p>}
      {feedbackMessage && <p className="success-text">{feedbackMessage}</p>}

      {loadingData ? (
        <div className="empty-state-card">
          <h2>Loading user data...</h2>
        </div>
      ) : (
        <div className="stack-layout">
          <article className="card-block">
            <div className="card-heading-row">
              <div>
                <p className="kicker">Overview</p>
                <h3>User activity snapshot</h3>
              </div>
            </div>
            <div className="admin-stats-grid">
              <div className="admin-stat-tile">
                <p className="table-sub">QR Links</p>
                <h4>{userReviewLinks.length}</h4>
              </div>
              <div className="admin-stat-tile">
                <p className="table-sub">Submissions</p>
                <h4>{submissionsCount}</h4>
              </div>
              <div className="admin-stat-tile">
                <p className="table-sub">Payments</p>
                <h4>{paymentsCount}</h4>
              </div>
              <div className="admin-stat-tile">
                <p className="table-sub">Place IDs</p>
                <h4>{uniquePlaceIds.length}</h4>
              </div>
            </div>
          </article>

          <article className="card-block">
            <div className="card-heading-row">
              <div>
                <p className="kicker">User Profile</p>
                <h3>Update and manage profile</h3>
              </div>
            </div>
            <form className="form-grid" onSubmit={handleSaveUser}>
              <label>
                User UID
                <input type="text" name="uid" value={uid} disabled />
              </label>

              <label>
                Full Name
                <input type="text" name="fullName" value={formValues.fullName} onChange={handleFormChange} />
              </label>

              <label>
                Email
                <input type="email" name="email" value={formValues.email} onChange={handleFormChange} />
              </label>

              <label>
                Phone Number
                <input type="text" name="phoneNumber" value={formValues.phoneNumber} onChange={handleFormChange} />
              </label>

              <label>
                Business Name
                <input type="text" name="businessName" value={formValues.businessName} onChange={handleFormChange} />
              </label>

              <label className="span-2">
                Business Description
                <textarea
                  name="businessDescription"
                  value={formValues.businessDescription}
                  onChange={handleFormChange}
                  rows={3}
                />
              </label>

              <label>
                Business Location
                <input type="text" name="businessLocation" value={formValues.businessLocation} onChange={handleFormChange} />
              </label>

              <label>
                Product List
                <input
                  type="text"
                  name="productList"
                  value={formValues.productList}
                  onChange={handleFormChange}
                  placeholder="Coffee, Cakes"
                />
              </label>

              <label className="admin-checkbox">
                <input
                  type="checkbox"
                  name="isAdmin"
                  checked={formValues.isAdmin}
                  onChange={handleFormChange}
                />
                Grant admin access
              </label>

              <div className="span-2 inline-actions">
                <button type="submit" className="btn btn-primary" disabled={savingUser}>
                  {savingUser ? "Saving..." : "Save User Profile"}
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => void handleDeleteUser()}
                  disabled={deletingUser}
                >
                  {deletingUser ? "Deleting..." : "Delete User and All Data"}
                </button>
              </div>
            </form>
          </article>

          <article className="card-block">
            <div className="card-heading-row">
              <div>
                <p className="kicker">Business Place IDs</p>
                <h3>Resolved Place IDs from QR links</h3>
              </div>
            </div>
            {uniquePlaceIds.length === 0 ? (
              <p>No Place ID found for this user yet.</p>
            ) : (
              <div className="mini-table">
                {uniquePlaceIds.map((placeIdItem) => (
                  <div className="mini-table-row" key={placeIdItem}>
                    <p className="mono-text">{placeIdItem}</p>
                  </div>
                ))}
              </div>
            )}
          </article>

          <article className="card-block">
            <div className="card-heading-row">
              <div>
                <p className="kicker">QR Links</p>
                <h3>Delete specific QR codes</h3>
              </div>
            </div>
            {userReviewLinks.length === 0 ? (
              <p>No QR links found for this user.</p>
            ) : (
              <div className="mini-table">
                {userReviewLinks.map((linkItem) => (
                  <div className="mini-table-row admin-row" key={linkItem.slug}>
                    <div>
                      <p className="table-main">{linkItem.businessName || linkItem.slug}</p>
                      <p className="table-sub">Slug: {linkItem.slug}</p>
                      <p className="table-sub">Place ID: {getPlaceIdForDisplay(linkItem) || "Not resolved"}</p>
                      <p className="table-sub">Created: {formatDate(linkItem.createdAt)}</p>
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

export default AdminUserProfilePage;
