export function PageBand({ title, description }: { title: string; description: string }) {
  return (
    <section className="-mx-[22px] -mt-[22px] bg-primary text-primary-foreground md:-mx-6 md:-mt-6">
      <div className="mx-auto flex w-full max-w-[75rem] flex-col gap-4 px-[22px] py-8 md:flex-row md:items-center md:justify-between md:px-6">
        <div className="min-w-0">
          <h1 className="text-balance text-display font-semibold">{title}</h1>
          <p className="mt-1 text-pretty text-body text-primary-foreground/90">{description}</p>
        </div>
      </div>
    </section>
  );
}
