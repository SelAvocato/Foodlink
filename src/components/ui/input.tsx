import * as React from "react"
import { cn } from "cn"

const sizeClasses = {
  default:
    "h-11 rounded-lg border-input text-base md:text-sm aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
  lg: "h-12 rounded-xl border-input-strong text-base aria-invalid:border-danger aria-invalid:ring-danger/20",
} as const

function Input({
  className,
  type,
  size = "default",
  ...props
}: Omit<React.ComponentProps<"input">, "size"> & { size?: keyof typeof sizeClasses }) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "w-full min-w-0 border bg-transparent px-4 py-1 transition-colors outline-none file:inline-flex file:h-8 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:ring-3 dark:bg-input/30 dark:disabled:bg-input/80",
        sizeClasses[size],
        className
      )}
      {...props}
    />
  )
}

export { Input }
