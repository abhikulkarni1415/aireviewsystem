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

export const heroStats = [];

export const featureList = [
  {
    icon: QrCode,
    title: "QR Code Review Links",
    description:
      "Generate unique QR codes that take customers directly to your review page. No login required.",
  },
  {
    icon: Bot,
    title: "AI-Powered Drafts",
    description:
      "Get intelligent review suggestions in seconds, then customize them before posting to Google.",
  },
  {
    icon: Gauge,
    title: "Simple Dashboard",
    description:
      "Track your review links and customer feedback all in one place. Easy setup, no technical skills needed.",
  },
];

export const testimonials = [
  {
    quote:
      "We went from 2 reviews a month to 15+ within weeks. The QR code at checkout really works, and the AI suggestions save us so much time.",
    name: "Rohit Verma",
    role: "Cafe Owner, Delhi",
  },
  {
    quote:
      "Our team was skeptical about AI, but these drafts actually sound like us. We just tweak a line or two and post them.",
    name: "Neha Kapoor",
    role: "Salon Manager, Jaipur",
  },
];

export const paymentPlans = [
  {
    id: "quarterly",
    title: "Quarterly",
    amountInr: 1499,
    durationMonths: 3,
    summary: "One store, QR + AI review page for 3 months",
  },
  {
    id: "halfyearly",
    title: "Half Yearly",
    amountInr: 2699,
    durationMonths: 6,
    summary: "One store, QR + AI review page for 6 months",
  },
  {
    id: "yearly",
    title: "Yearly",
    amountInr: 4499,
    durationMonths: 12,
    summary: "Best value annual subscription for uninterrupted QR reviews",
  },
];
