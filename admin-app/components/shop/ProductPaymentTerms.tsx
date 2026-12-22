'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { formatPhp } from '@/lib/commerce';

const terms = [6, 12, 24, 36];

export function ProductPaymentTerms({ priceMinor, downpaymentMinor }: {
  priceMinor: number;
  downpaymentMinor: number;
}) {
  const [term, setTerm] = useState(24);
  const monthly = Math.round(Math.max(0, priceMinor - downpaymentMinor) / term);

  return (
    <section className="space-y-3 border-t pt-4" aria-labelledby="installment-estimator-heading">
      <h2 id="installment-estimator-heading" className="text-base font-semibold">Installment estimator</h2>
      <fieldset className="space-y-1">
        <legend className="mb-2 text-xs font-medium text-muted-foreground">Term in months</legend>
        <div className="grid grid-cols-4 gap-1 rounded-lg bg-muted p-1">
          {terms.map((months) => (
            <Button key={months} type="button" variant={term === months ? 'default' : 'ghost'} size={null}
              aria-pressed={term === months} onClick={() => setTerm(months)} className="min-h-10 min-w-0 px-1 aria-pressed:font-semibold">
              {months}
            </Button>
          ))}
        </div>
        <p className="pt-2 text-xl font-bold text-foreground" aria-live="polite">Est. {formatPhp(monthly)}/mo</p>
        <p className="text-xs text-muted-foreground">Estimate only. Interest and fees are excluded.</p>
      </fieldset>
    </section>
  );
}
