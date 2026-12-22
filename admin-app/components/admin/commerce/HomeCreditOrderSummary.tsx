import { formatPhp } from "@/lib/commerce";

export function HomeCreditOrderSummary({
  details,
  totalMinor,
}: {
  details: {
    accountNo: string;
    downpaymentMinor: number;
    termsMonths: number;
    monthlyPaymentMinor: number;
  };
  totalMinor: number;
}) {
  return (
    <>
      <div>
        <dt className="text-xs text-muted-foreground">Home Credit account</dt>
        <dd className="font-medium">{details.accountNo}</dd>
      </div>
      <div>
        <dt className="text-xs text-muted-foreground">Actual downpayment</dt>
        <dd className="font-medium">{formatPhp(details.downpaymentMinor)}</dd>
      </div>
      <div>
        <dt className="text-xs text-muted-foreground">Financed balance</dt>
        <dd className="font-medium">{formatPhp(totalMinor - details.downpaymentMinor)}</dd>
      </div>
      <div>
        <dt className="text-xs text-muted-foreground">Sales revenue</dt>
        <dd className="font-medium">{formatPhp(totalMinor)}</dd>
      </div>
      <div>
        <dt className="text-xs text-muted-foreground">Financing term</dt>
        <dd className="font-medium">{details.termsMonths} months</dd>
      </div>
      <div>
        <dt className="text-xs text-muted-foreground">Monthly payment</dt>
        <dd className="font-medium">{formatPhp(details.monthlyPaymentMinor)}</dd>
      </div>
    </>
  );
}
