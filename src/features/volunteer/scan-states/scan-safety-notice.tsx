"use client";

import { AlertCircle, CheckCircle2, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";

export type ScanSafetyKind =
  | "qr_unverified"
  | "already_picked_up"
  | "screening_flagged"
  | "screening_review";

export interface ScanSafetyNoticeProps {
  kind: ScanSafetyKind;
  pickedUpAt?: string;
}

const notices: Record<ScanSafetyKind, { title: string; body: string; action: string; role: "alert" | "status"; icon: React.ReactNode; tone: "error" | "success" | "warning" }> = {
  qr_unverified: {
    title: "QR cannot be verified",
    body: "Wrong volunteer, invalid token, wrong stage, or expired pickup window.",
    action: "Scan the correct label or contact staff.",
    role: "alert",
    icon: <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />,
    tone: "error",
  },
  already_picked_up: {
    title: "Pickup already recorded",
    body: "This donation was picked up at {pickedUpAt}.",
    action: "Repeated scans do not create another pickup.",
    role: "status",
    icon: <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />,
    tone: "success",
  },
  screening_flagged: {
    title: "Visual screening flagged",
    body: "Visible spoilage was detected. Accept pickup is disabled.",
    action: "Reject pickup and enter the reason.",
    role: "alert",
    icon: <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />,
    tone: "error",
  },
  screening_review: {
    title: "Photo needs human judgment",
    body: "The visual result is inconclusive (Review).",
    action: "Use all three checks. Reject whenever unsure.",
    role: "status",
    icon: <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden="true" />,
    tone: "warning",
  },
};

const toneStyles: Record<"error" | "success" | "warning", string> = {
  error: "bg-[#FCEDEB] border-[#F5C6C3] text-[#B3261E]",
  success: "bg-[#EAF4EE] border-[#C5E6D0] text-[#14532D]",
  warning: "bg-[#FFF4DE] border-[#FDE68A] text-[#854D0E]",
};

export function ScanSafetyNotice({ kind, pickedUpAt }: ScanSafetyNoticeProps) {
  const notice = notices[kind];
  const body = kind === "already_picked_up" && pickedUpAt
    ? notice.body.replace("{pickedUpAt}", pickedUpAt)
    : notice.body;

  return (
    <div
      role={notice.role}
      className={cn(
        "rounded-xl border p-4",
        toneStyles[notice.tone],
      )}
    >
      <div className="flex gap-3">
        <div className="flex-shrink-0" aria-hidden="true">
          {notice.icon}
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="text-base font-semibold">{notice.title}</h3>
          <p className="mt-1 text-sm">{body}</p>
          <p className="mt-1 text-sm font-medium">{notice.action}</p>
        </div>
      </div>
    </div>
  );
}