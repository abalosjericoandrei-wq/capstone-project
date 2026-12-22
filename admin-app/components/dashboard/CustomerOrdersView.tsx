import { SmartLink } from "@/components/ui/SmartLink";
import { ArrowLeft } from "lucide-react";
import { CustomerOrdersQuery } from "@/components/dashboard/CustomerOrdersQuery";

export function CustomerOrdersView() {
  return (
    <div className="mx-auto min-w-0 max-w-7xl space-y-2">
      <SmartLink
        href="/" prefetch={false}
        className="inline-flex min-h-8 items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground hover:underline"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to storefront
      </SmartLink>
      <CustomerOrdersQuery />
    </div>
  );
}
