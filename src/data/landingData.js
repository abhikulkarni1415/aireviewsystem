import {
  Bot,
  Gauge,
  QrCode,
  ShieldCheck,
  Star,
  Wallet,
} from "lucide-react";

export const navLinks = [
  { label: "Home", path: "/" },
  { label: "About", path: "/about" },
  { label: "Privacy", path: "/privacy" },
  { label: "Contact", path: "/contact" },
];

export const heroStats = [
  { label: "Businesses onboard", value: "2,500+" },
  { label: "Avg. rating lift", value: "+1.2 stars" },
  { label: "Review drafts generated", value: "120K+" },
];

export const featureList = [
  {
    icon: QrCode,
    title: "Smart QR Routing",
    description:
      "Create a custom QR for each outlet and send customers directly to your branded review page.",
  },
  {
    icon: Star,
    title: "Rating-First Experience",
    description:
      "Customers select rating first, then get a response-friendly flow designed for better review completion.",
  },
  {
    icon: Bot,
    title: "AI Review Suggestions",
    description:
      "Generate review comments based on your business type, products, location, and service style.",
  },
  {
    icon: ShieldCheck,
    title: "Firebase-Ready Security",
    description:
      "Authentication and business data are handled through Firebase Auth and Firestore.",
  },
  {
    icon: Gauge,
    title: "Owner Dashboard",
    description:
      "Track your links, review submissions, and business profile data from one control center.",
  },
  {
    icon: Wallet,
    title: "Payment Placeholder",
    description:
      "A temporary checkout path is included so you can later drop in Stripe, Razorpay, or any gateway.",
  },
];

export const testimonials = [
  {
    quote:
      "We placed one QR stand at checkout and started receiving detailed 5-star reviews in less than a week.",
    name: "Rohit Verma",
    role: "Cafe Owner, Delhi",
  },
  {
    quote:
      "The AI drafts save our staff time and still sound natural because we can edit every line before posting.",
    name: "Neha Kapoor",
    role: "Salon Manager, Jaipur",
  },
  {
    quote:
      "Having one dashboard for team profile, location links, and review history made rollout very easy.",
    name: "Aamir Khan",
    role: "Retail Chain Ops, Pune",
  },
];

export const paymentPlans = [
  {
    id: "starter",
    title: "Starter",
    amountInr: 499,
    summary: "One store, QR + AI review page, basic dashboard",
  },
  {
    id: "growth",
    title: "Growth",
    amountInr: 1499,
    summary: "Multi-outlet support, priority AI suggestions, analytics-ready",
  },
  {
    id: "scale",
    title: "Scale",
    amountInr: 3499,
    summary: "Advanced support, custom workflows, priority integrations",
  },
];
