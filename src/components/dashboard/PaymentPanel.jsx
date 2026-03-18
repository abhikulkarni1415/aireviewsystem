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
          <h3>Temporary checkout placeholder</h3>
        </div>
      </div>

      <p>
        This section is intentionally temporary. Hook your real gateway later and keep the same
        UI flow.
      </p>

      <div className="plan-grid">
        {paymentPlans.map((plan) => (
          <article className="plan-card" key={plan.id}>
            <h4>{plan.title}</h4>
            <p className="plan-price">{formatCurrency(plan.amountInr)}</p>
            <p>{plan.summary}</p>
            <button
              type="button"
              className="btn btn-small btn-primary"
              disabled={processing}
              onClick={() => onStartCheckout(plan)}
            >
              <CreditCard size={14} />
              {processing ? "Processing..." : "Start Temporary Checkout"}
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
