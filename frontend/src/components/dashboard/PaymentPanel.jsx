import { CreditCard } from "lucide-react";
import { paymentPlans } from "../../data/landingData";

function formatCurrency(amountInr) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amountInr);
}

function PaymentPanel({ onStartCheckout, latestPayment, processing }) {
  return (
    <article className="card-block">
      <div className="card-heading-row">
        <div>
          <p className="kicker">Payment Gateway</p>
          <h3>Subscription plans</h3>
        </div>
      </div>

      <p>
        Select a plan to activate your QR links for the chosen subscription duration.
      </p>
      <p className="small-note">Charges and taxes excluded.</p>

      <div className="plan-grid">
        {paymentPlans.map((plan) => (
          <article className="plan-card" key={plan.id}>
            <h4>{plan.title}</h4>
            <p className="plan-price">{formatCurrency(plan.amountInr)}</p>
            <p className="small-note">Duration: {plan.durationMonths} month(s)</p>
            <p>{plan.summary}</p>
            <button
              type="button"
              className="btn btn-small btn-primary"
              onClick={() => onStartCheckout(plan)}
              aria-disabled={processing}
            >
              <CreditCard size={14} />
              {processing ? "Processing..." : "Activate Subscription"}
            </button>
          </article>
        ))}
      </div>

      {latestPayment && (
        <div className="payment-log">
          <p>
            Last Transaction: {latestPayment.id} ({latestPayment.gatewayType})
          </p>
          <p>Status: {latestPayment.status}</p>
          <p>{latestPayment.message}</p>
        </div>
      )}
    </article>
  );
}

export default PaymentPanel;
