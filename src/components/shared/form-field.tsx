"use client";

import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const sizeText = {
  default: { text: "text-xs leading-[18px]", error: "text-destructive" },
  lg: { text: "text-sm leading-5", error: "text-danger" },
} as const;

type ControlProps = { id: string; "aria-describedby"?: string; "aria-invalid"?: true };

/**
 * Label + control + hint + error. Error text stays beside the field (design rule).
 * Usage: <FormField label="Email" error={e}>{(p) => <Input {...p} name="email" />}</FormField>
 */
export function FormField({
  label,
  labelAction,
  hint,
  error,
  action,
  className,
  size = "default",
  children,
}: {
  label: string;
  /** Rendered on the same row as the label, e.g. a "Forgot password?" link. */
  labelAction?: ReactNode;
  hint?: string;
  error?: string;
  /** Rendered below the control, aligned to the right. */
  action?: ReactNode;
  className?: string;
  /** "lg" gives a 14px label, hint and error, and danger-colored errors. */
  size?: keyof typeof sizeText;
  children: (props: ControlProps) => ReactNode;
}) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errId].filter(Boolean).join(" ") || undefined;
  const t = sizeText[size];
  return (
    <div className={cn("space-y-2", className)}>
      <div className={labelAction ? "flex items-center justify-between gap-2" : undefined}>
        <label htmlFor={id} className={cn("block font-medium text-foreground", t.text)}>
          {label}
        </label>
        {labelAction ? <div className={cn("font-medium", t.text)}>{labelAction}</div> : null}
      </div>
      {children({ id, "aria-describedby": describedBy, "aria-invalid": error ? true : undefined })}
      {action ? <div className="flex justify-end">{action}</div> : null}
      {hint ? (
        <p id={hintId} className={cn("text-muted-foreground", t.text)}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errId} role="alert" className={cn("font-medium", t.text, t.error)}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
