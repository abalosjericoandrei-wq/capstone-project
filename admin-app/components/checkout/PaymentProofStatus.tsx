export function PaymentProofStatus({ approved, reference }: {
  approved: boolean;
  reference?: string | null;
}) {
  return (
    <div role="status" className={"space-y-1 rounded-lg border p-4 text-sm " + (
      approved
        ? "border-teal-300 bg-teal-50 text-teal-950 dark:border-teal-800 dark:bg-teal-950 dark:text-teal-100"
        : "border-border bg-accent text-accent-foreground"
    )}>
      <p className="font-semibold">{approved ? "Payment verified" : "Payment proof submitted"}</p>
      <p>{approved ? "Staff approved your payment proof." : "Your payment proof is awaiting staff review."}</p>
      {reference && <p className="break-words">Payment reference: <strong>{reference}</strong></p>}
    </div>
  );
}
