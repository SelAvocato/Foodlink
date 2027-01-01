import Link from "next/link";
import { Button } from "@/components/ui/button";

export function DonateFoodButton() {
  return (
    <Button
      asChild
      className="w-full shrink-0 bg-card text-primary hover:bg-card/90 focus-visible:ring-primary-foreground sm:w-auto sm:min-w-[210px]"
    >
      <Link href="/donor/donate">Donate food</Link>
    </Button>
  );
}
