import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { fraunces } from "@/lib/fonts";
import { roleHome } from "@/lib/role-home";
import { PublicFooter } from "@/features/public/public-footer";
import { PublicHeader } from "@/features/public/public-header";
import { publicLinks } from "@/features/public/public-page-shell";
import { AuthSplitLayout } from "@/features/auth/auth-split-layout";
import { HowADonationMoves } from "@/features/auth/how-a-donation-moves";
import { LoginForm } from "./login-form";

const registerLinkClass =
  "inline-flex h-12 items-center justify-center rounded-xl border border-border bg-card px-4 text-base font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export const metadata: Metadata = {
  title: "Log in - FoodLink",
  description: "Sign in to the FoodLink donor and volunteer portal.",
};

export default async function LoginPage() {
  const session = await getServerSession(authOptions);
  if (session?.user) {
    redirect(roleHome(session.user.role));
  }

  return (
    <div className={`flex min-h-dvh flex-col bg-background ${fraunces.variable}`}>
      <PublicHeader
        links={[
          { label: "Home", href: publicLinks.home },
          { label: "How it works", href: publicLinks.howItWorks },
          { label: "About us", href: publicLinks.about },
          { label: "Food safety", href: publicLinks.safety },
        ]}
        loginHref={publicLinks.login}
        signUpHref="/#join"
      />
      <AuthSplitLayout
        formTitle="Log in to FoodLink"
        formSubtitle="Use the email and password you registered with."
        aside={<HowADonationMoves />}
      >
        <LoginForm
          footer={
            <div className="border-t border-border pt-6">
              <p className="text-base font-medium text-foreground">New to FoodLink?</p>
              <p className="mt-1 text-sm leading-5 text-muted-foreground">
                New accounts are reviewed before they can log in.
              </p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <Link href="/register/donor" className={registerLinkClass}>
                  Register as a donor
                </Link>
                <Link href="/register/volunteer" className={registerLinkClass}>
                  Register as a volunteer
                </Link>
              </div>
            </div>
          }
        />
      </AuthSplitLayout>
      <PublicFooter
        compact
        notes={[
          "Contact information and organization location await confirmation.",
          "No personal beneficiary information is shown publicly.",
        ]}
        links={[
          { label: "Home", href: publicLinks.home },
          { label: "How it works", href: publicLinks.howItWorks },
          { label: "About & contact", href: publicLinks.about },
          { label: "Food safety", href: publicLinks.safety },
        ]}
      />
    </div>
  );
}
