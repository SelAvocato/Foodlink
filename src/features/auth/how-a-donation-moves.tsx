const steps = [
  { title: "Posted", text: "A donor lists surplus food with a photo." },
  { title: "Accepted", text: "The organization reviews the donation and accepts it." },
  { title: "Assigned", text: "A volunteer is assigned to pick it up." },
  { title: "Picked up", text: "The volunteer scans the QR label and inspects the food." },
  { title: "Delivered", text: "A second scan confirms the handover." },
  { title: "Closed", text: "The portions given out are recorded." },
];

export function HowADonationMoves() {
  return (
    <section
      aria-labelledby="how-a-donation-moves"
      className="rounded-3xl bg-primary p-6 text-primary-foreground sm:p-8 lg:p-10"
    >
      <h2 id="how-a-donation-moves" className="font-display text-2xl font-semibold leading-8">
        How a donation moves
      </h2>
      <ol className="mt-6">
        {steps.map((step, index) => (
          <li key={step.title} className="relative flex gap-4 pb-6 last:pb-0">
            {index < steps.length - 1 ? (
              <span aria-hidden className="absolute bottom-0 left-4 top-8 w-px -translate-x-1/2 bg-primary-foreground/30" />
            ) : null}
            <span className="relative grid size-8 shrink-0 place-items-center rounded-full bg-primary-foreground text-sm font-semibold text-primary">
              {index + 1}
            </span>
            <div>
              <p className="text-base font-semibold leading-6">{step.title}</p>
              <p className="text-sm leading-5 text-primary-foreground/90">{step.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
