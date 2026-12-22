import Image from "next/image";
import { SmartLink } from "@/components/ui/SmartLink";
import { Clock3, Mail, Phone } from "lucide-react";
import { LegalFooterLinks } from "@/components/layout/LegalFooterLinks";
import type { StorefrontBusinessInfo } from "@/data/commerce/system-settings";
import {
  defaultBusinessHours,
  footerBranchName,
  orderStorefrontBranches,
} from "@/lib/storefront-branches";
import {
  serviceBookingPath,
  serviceSignInPath,
} from "@/lib/storefront-service";
import { facebookUrl, messengerUrl } from "@/lib/support-chat/messenger-link";

const heading = "text-sm font-semibold text-[#e0f2ef]";
const links =
  "mt-3 flex flex-col items-start gap-2.5 text-xs text-[#f4ede4] leading-5 [&_a]:underline-offset-4 [&_a:hover]:underline";

export function StorefrontFooter({
  businessInfo,
  branches,
  canBook,
}: {
  businessInfo: StorefrontBusinessInfo | null;
  branches: { id: string; name: string; address: string }[];
  canBook: boolean;
}) {
  const phone = businessInfo?.phone?.trim().slice(1) || "09380754139";
  const email = businessInfo?.email?.trim();
  const hours = businessInfo?.businessHours?.trim() || defaultBusinessHours;

  return (
    <footer
      data-chat-footer
      className="mt-8 border-t border-white/15 bg-[#264653] text-[#f4ede4] [&_a]:text-[#f4ede4] [&_a:hover]:text-white [&_a:focus-visible]:outline-white"
    >
      <div className="mx-auto max-w-7xl px-4 py-9 sm:px-6 sm:py-11">
        <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:gap-x-8 lg:grid-cols-[1.1fr_1.15fr_1fr_1fr]">
          <section className="col-span-2 sm:col-span-1">
            <SmartLink
              prefetch={false}
              href="/"
              className="inline-flex items-center gap-2 text-lg font-semibold"
            >
              {businessInfo?.logoUrl && (
                <Image
                  src={businessInfo.logoUrl}
                  alt=""
                  width={40}
                  height={40}
                  className="size-10 shrink-0 rounded-md object-contain"
                />
              )}
              {businessInfo?.businessName || "NJET"}
            </SmartLink>
            <p className="mt-3 text-sm leading-6 text-[#f4ede4]">
              Serving Cavite e-bike riders since 2023
            </p>
            {(facebookUrl || messengerUrl) && (
              <nav
                aria-label="NJET social links"
                className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm underline-offset-4 [&_a:hover]:underline"
              >
                {facebookUrl && (
                  <a
                    href={facebookUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {" "}
                    Facebook
                  </a>
                )}
                {messengerUrl && (
                  <a
                    href={messengerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Messenger
                  </a>
                )}
              </nav>
            )}
          </section>

          <section className="col-span-2 min-w-0 sm:col-span-1">
            <h2 className={heading}>Contact &amp; Hours</h2>
            <address className={`${links} not-italic`}>
              <a
                href={`tel:${phone.replace(/[^+0-9]/g, "")}`}
                className="flex items-start gap-2"
              >
                <Phone
                  className={`${heading} mt-0.5 size-4 shrink-0`}
                  aria-hidden="true"
                />
                +63{phone}
              </a>
              {email && (
                <a
                  href={`mailto:${email}`}
                  className="flex min-w-0 items-start gap-2"
                >
                  <Mail
                    className={`${heading} mt-0.5 size-4 shrink-0`}
                    aria-hidden="true"
                  />
                  <span className="break-all">{email}</span>
                </a>
              )}
            </address>
            <p className="mt-3 flex items-start gap-2 text-xs text-[#f4ede4] leading-5">
              <Clock3
                className={`${heading} mt-0.5 size-4 shrink-0`}
                aria-hidden="true"
              />
              {hours}
            </p>
          </section>

          <section>
            <h2 className={heading}>Quick Links &amp; Branches</h2>
            <nav aria-label="Shop and branches" className={links}>
              <SmartLink prefetch={false} href="/shop">
                Catalog
              </SmartLink>
              <SmartLink prefetch={false} href="/#about-njet">
                About us
              </SmartLink>
              <SmartLink prefetch={false} href="/#services">
                Parts &amp; Service
              </SmartLink>
              {orderStorefrontBranches(branches).map((branch) => (
                <SmartLink
                  prefetch={false}
                  key={branch.id}
                  href={{
                    pathname: "/",
                    query: { branch: branch.id },
                    hash: "branches",
                  }}
                >
                  {footerBranchName(branch)}
                </SmartLink>
              ))}
            </nav>
          </section>

          <section>
            <h2 className={heading}>My Account &amp; Help</h2>
            <nav aria-label="Customer account and help" className={links}>
              {canBook ? (
                <>
                  <SmartLink prefetch={false} href="/profile">
                    My profile
                  </SmartLink>
                  <SmartLink href="/orders" prefetch={false}>
                    My orders
                  </SmartLink>
                </>
              ) : (
                <>
                  <SmartLink prefetch={false} href="/login" showPending>
                    Sign in
                  </SmartLink>
                  <SmartLink prefetch={false} href="/register">
                    Join us
                  </SmartLink>
                </>
              )}
              <SmartLink
                href={canBook ? serviceBookingPath : serviceSignInPath}
                prefetch={false}
              >
                Book a Service
              </SmartLink>
              <SmartLink prefetch={false} href="/help">
                Help Center
              </SmartLink>
              <SmartLink prefetch={false} href="/chat">
                Chat on Website
              </SmartLink>
            </nav>
            <LegalFooterLinks />
          </section>
        </div>
        <p className="flex items-center justify-center gap-2 mt-8 border-t border-white/20 pt-4 text-xs">
          © 2026 {businessInfo?.businessName || "NJET"}. All rights reserved.
        </p>
      </div>
    </footer>
  );
}
