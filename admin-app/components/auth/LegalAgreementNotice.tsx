import Link from "next/link";
import { cn } from "@/lib/utils";

export function LegalAgreementNotice({ className }: { className?: string }) {
  return (
    <p
      className={cn(
        " text-xs leading-relaxed text-muted-foreground",
        className,
      )}
    >
      By continuing, you agree to our{" "}
      <Link prefetch={false}
        href="/terms"
        target="_blank"
        rel="noopener noreferrer"
        className="underline underline-offset-2"
      >
        Terms &amp; Conditions
      </Link>
      {" and "}
      <Link prefetch={false}
        href="/privacy"
        target="_blank"
        rel="noopener noreferrer"
        className="underline underline-offset-2"
      >
        Privacy Policy
      </Link>
      .
    </p>
  );
}
