import type { ReactNode } from "react";

export function AuthSplitLayout({
  formTitle,
  formSubtitle,
  aside,
  children,
}: {
  formTitle: string;
  formSubtitle: string;
  aside: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="flex-1">
      <div className="mx-auto grid w-full max-w-[1120px] gap-6 px-4 py-8 sm:px-6 lg:grid-cols-2 lg:gap-10 lg:py-12">
        <section className="flex items-start lg:items-center">
          <div className="w-full rounded-2xl border border-border bg-card p-6 sm:p-8">
            <h1 className="font-display text-title font-semibold text-foreground sm:text-display">{formTitle}</h1>
            <p className="mt-2 text-body-lg text-muted-foreground">{formSubtitle}</p>
            <div className="mt-8">{children}</div>
          </div>
        </section>
        {aside}
      </div>
    </main>
  );
}
