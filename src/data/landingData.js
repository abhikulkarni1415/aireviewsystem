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
