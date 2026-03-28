# VibeCheck

AI-based Google review system built with React + Vite, designed for local businesses and multi-store operators.

## Features Implemented

- Public marketing site with navbar, hero, features, testimonials, and footer.
- About, Privacy Policy, and Contact pages with production-ready content.
- Authentication flows with:
	- Email + password
	- Phone OTP
	- Google sign-in
- Firebase-backed auth/data with Firestore as the source of truth.
- User dashboard where each account can:
	- Manage business profile
	- Create QR review links for Google Maps stores (subscription-time limited)
	- View review submissions and payment placeholder logs
- Admin console at `/adminConsole` where admin users can:
	- Login with email/password and role-based access (`isAdmin: true` in user profile)
	- View all users, links, submissions, payments, and total review count
	- Check each user's remaining subscription time and payment activity
	- Add/update user profiles and remove user data
	- Update runtime AI API provider/model/key without redeploy
- Public QR destination page where customers can:
	- Select star rating
	- Receive AI-generated review suggestion based on business profile
	- Edit review text before submit
	- Continue to Google Maps (manual final posting)
- Temporary payment gateway section (placeholder) with transactions saved in Firestore.
- Subscription model support (3 month, 6 month, yearly plans) with QR expiration enforcement.

## Tech Stack

- React 18
- React Router 6
- Vite
- Firebase SDK (Auth + Firestore ready)
- qrcode.react
- lucide-react

## Getting Started

1. Install dependencies:

```bash
npm install
```

2. Copy and configure environment variables:

```bash
copy .env.example .env
```

3. Replace temporary env values in `.env` with your real keys:

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`
- `VITE_FIREBASE_MEASUREMENT_ID`
- `VITE_FIRESTORE_AUTO_DETECT_LONG_POLLING` (optional)
- `VITE_FIRESTORE_FORCE_LONG_POLLING` (optional)
- `VITE_AI_PROVIDER`
- `VITE_AI_API_KEY`
- `VITE_PAYMENT_GATEWAY_KEY`
- `VITE_GOOGLE_MAPS_API_KEY` (required for auto Place ID lookup when URL does not already include Place ID)

4. Start development server:

```bash
npm run dev
```

5. Build for production:

```bash
npm run build
```

## Important Notes

- Firebase configuration is required for auth and data operations (profile, links, submissions, and payment logs).
- Firestore rules should allow public `read` on `reviewLinks` and public `create` on `reviewSubmissions` for QR flow.
- Firestore rules should include admin checks using `users/{uid}.isAdmin == true` for admin console operations.
- If your network/proxy blocks Firestore streaming transport, set `VITE_FIRESTORE_FORCE_LONG_POLLING=true`.
- Google Maps review submission is intentionally manual due platform policy limits. The app stores and copies the review draft, then opens Google Maps.
- QR link creation now resolves Google Place ID and stores canonical Google review URL format: `https://search.google.com/local/writereview?placeid=...`.
- For best results, paste Google Maps business share link from: Google Maps -> open your business -> Share -> Copy link.
- Payment flow is temporary and designed for easy replacement with Razorpay/Stripe/PayU later.
- Runtime API key updates are stored in Firestore `appSettings/runtime` and read by the client at runtime.

## Project Routes

- `/` Home
- `/about` About
- `/privacy` Privacy Policy
- `/contact` Contact
- `/auth` Login/Signup
- `/dashboard` Protected owner dashboard
- `/adminConsole` Admin login and management console
- `/r/:slug` Public review page for QR links
