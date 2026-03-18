import { useEffect, useState } from "react";

function toFormValues(profile, user) {
  return {
    fullName: profile?.fullName || user?.displayName || "",
    email: profile?.email || user?.email || "",
    phoneNumber: profile?.phoneNumber || user?.phoneNumber || "",
    businessName: profile?.businessName || "",
    businessDescription: profile?.businessDescription || "",
    businessLocation: profile?.businessLocation || "",
    productList: Array.isArray(profile?.productList) ? profile.productList.join(", ") : "",
  };
}

function ProfilePanel({ profile, user, onSave, saving }) {
  const [formValues, setFormValues] = useState(() => toFormValues(profile, user));

  useEffect(() => {
    setFormValues(toFormValues(profile, user));
  }, [profile, user]);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormValues((previousState) => ({
      ...previousState,
      [name]: value,
    }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    await onSave(formValues);
  };

  return (
    <article className="card-block">
      <div className="card-heading-row">
        <div>
          <p className="kicker">Business Profile</p>
          <h3>Account and store details</h3>
        </div>
      </div>

      <form className="form-grid" onSubmit={handleSubmit}>
        <label>
          Full Name
          <input
            type="text"
            name="fullName"
            value={formValues.fullName}
            onChange={handleChange}
            required
          />
        </label>

        <label>
          Email
          <input
            type="email"
            name="email"
            value={formValues.email}
            onChange={handleChange}
            required
          />
        </label>

        <label>
          Phone Number
          <input
            type="tel"
            name="phoneNumber"
            value={formValues.phoneNumber}
            onChange={handleChange}
            required
          />
        </label>

        <label>
          Business Name
          <input
            type="text"
            name="businessName"
            value={formValues.businessName}
            onChange={handleChange}
            required
          />
        </label>

        <label className="span-2">
          Business Description
          <textarea
            name="businessDescription"
            value={formValues.businessDescription}
            onChange={handleChange}
            rows={4}
            required
          />
        </label>

        <label>
          Business Location
          <input
            type="text"
            name="businessLocation"
            value={formValues.businessLocation}
            onChange={handleChange}
            required
          />
        </label>

        <label>
          Product List
          <input
            type="text"
            name="productList"
            value={formValues.productList}
            onChange={handleChange}
            placeholder="Coffee, Cakes, Sandwiches"
            required
          />
        </label>

        <div className="span-2 inline-actions">
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? "Saving..." : "Save Profile"}
          </button>
        </div>
      </form>
    </article>
  );
}

export default ProfilePanel;
