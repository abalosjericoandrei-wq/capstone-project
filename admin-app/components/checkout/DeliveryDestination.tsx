'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { resolvePhilippineAddress } from '@/data/resolve-philippine-address';
import { Button } from '@/components/ui/Button';
import type { useDeliveryQuote } from './useDeliveryQuote';

const Map = dynamic(() => import('@/components/admin/commerce/BranchLocationMap'), { ssr: false });
export type DeliveryPin = { latitude: number; longitude: number };

type ResolvedAddress = Awaited<ReturnType<typeof resolvePhilippineAddress>>;

export function DeliveryDestination({ delivery, onAddressResolved }: {
  delivery: ReturnType<typeof useDeliveryQuote>;
  onAddressResolved: (pin: DeliveryPin, address: ResolvedAddress) => void;
}) {
  const { destination, pinConfirmed, locating, selectPin } = delivery;
  const queryClient = useQueryClient();
  const request = useRef(0);
  const [updating, setUpdating] = useState(false);
  const [feedback, setFeedback] = useState('');
  useEffect(() => () => { request.current += 1; }, []);

  async function pickPin(latitude: number, longitude: number) {
    const current = ++request.current;
    const pin = { latitude, longitude };
    selectPin(pin, undefined, false);
    setUpdating(true);
    setFeedback('');
    try {
      await new Promise((resolve) => setTimeout(resolve, 400));
      if (current !== request.current) return;
      const address = await resolvePhilippineAddress(queryClient, latitude, longitude);
      if (current !== request.current) return;
      onAddressResolved(pin, address);
      if (!address.barangayCode) setFeedback('Select your barangay to complete the delivery address.');
    } catch {
      if (current === request.current) setFeedback('Could not look up this pin. Check the address fields and confirm the pin manually.');
    } finally {
      if (current === request.current) setUpdating(false);
    }
  }
  return (
    <div className="space-y-3">
      <h3 className="text-sm font-semibold">Delivery pin</h3>
      <p className="text-sm text-muted-foreground">Click the map or drag the pin to your delivery entrance.</p>
      <Map label="Delivery pin map" position={destination ? [destination.latitude, destination.longitude] : null}
        draggablePin onPick={(latitude, longitude) => void pickPin(latitude, longitude)} />
      {feedback && <p role="status" className="text-sm text-muted-foreground">{feedback}</p>}
      {updating ? <p role="status" className="text-sm text-muted-foreground">Updating address from pin...</p>
        : locating ? <p role="status" className="text-sm text-muted-foreground">Finding your address on the map…</p>
        : !destination ? <p className="text-sm text-muted-foreground">Select your barangay, use your current location, or place a pin on the map.</p>
          : pinConfirmed ? <p role="status" className="text-sm text-muted-foreground">Delivery pin confirmed.</p>
            : <Button type="button" variant="outline" onClick={() => selectPin(destination)}>Confirm delivery pin</Button>}
    </div>
  );
}
