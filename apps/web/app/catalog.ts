import type { ScanType } from "@scamshield/shared-types";
import {
  BriefcaseBusiness,
  FileText,
  Image as ImageIcon,
  Link2,
  Mail,
  MessageSquare,
  ScanQrCode,
} from "lucide-react";

export const scanners = {
  url: {
    title: "URL scanner",
    icon: Link2,
    description:
      "Inspect links for misleading domains and suspicious URL patterns.",
    input: "Website URL",
    placeholder: "https://example.com",
    checks: ["Domain structure", "Lookalike hosts", "Encoded characters"],
  },
  email: {
    title: "Email analyzer",
    icon: Mail,
    description:
      "Review email text for impersonation, pressure and credential requests.",
    input: "Email content",
    placeholder: "Sender, reply-to and email body",
    checks: ["Sender mismatches", "Credential requests", "Unexpected payments"],
  },
  message: {
    title: "Message analyzer",
    icon: MessageSquare,
    description: "Recognize common scam tactics in SMS and chat messages.",
    input: "Message content",
    placeholder: "Paste the message you want to check",
    checks: ["OTP requests", "Urgency and threats", "Fake prizes"],
  },
  "job-offer": {
    title: "Job offer analyzer",
    icon: BriefcaseBusiness,
    description:
      "Spot hiring fees and suspicious promises in recruitment offers.",
    input: "Offer details",
    placeholder: "Paste the job or internship offer",
    checks: [
      "Upfront fees",
      "Guaranteed selection",
      "Sensitive document requests",
    ],
  },
  screenshot: {
    title: "Screenshot scanner",
    icon: ImageIcon,
    description:
      "Read text in screenshots and look for payment and phishing signals.",
    input: "Screenshot image",
    placeholder: "Local image selection",
    checks: ["Text extraction", "Suspicious links", "Payment instructions"],
  },
  qr: {
    title: "QR code scanner",
    icon: ScanQrCode,
    description: "Inspect a QR code’s destination before opening or paying.",
    input: "QR code image",
    placeholder: "Local image selection",
    checks: ["Payload type", "Link destination", "Payment details"],
  },
  pdf: {
    title: "PDF document analyzer",
    icon: FileText,
    description: "Review document text for suspicious instructions or offers.",
    input: "PDF document",
    placeholder: "Local PDF selection",
    checks: [
      "Document text",
      "Embedded links",
      "Recruitment and payment patterns",
    ],
  },
} satisfies Record<
  ScanType,
  {
    title: string;
    icon: typeof Link2;
    description: string;
    input: string;
    placeholder: string;
    checks: string[];
  }
>;
