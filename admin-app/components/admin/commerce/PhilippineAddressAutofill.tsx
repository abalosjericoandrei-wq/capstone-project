'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { LocateFixed, LoaderCircle } from 'lucide-react';
import { resolvePhilippineAddress } from '@/data/resolve-philippine-address';
import type { SearchableSelectOption } from '@/components/ui/SearchableSelect';

type AutofilledAddress = {
  latitude: number;
  longitude: number;
  provinceCode: string;
  province: string;
  cityCode: string;
  city: string;
  barangayCode: string;
  barangay: string;
  postalCode: string;
};

function getCurrentPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      resolve,
      (error) => {
        const message = error.code === error.PERMISSION_DENIED
          ? 'Location permission was denied. Allow access in your browser settings or enter the address manually.'
          : error.code === error.TIMEOUT
            ? 'The location request timed out. Try again or enter the address manually.'
            : 'Your current location is unavailable. Try again or enter the address manually.';
        reject(new Error(message));
      },
      { enableHighAccuracy: false, maximumAge: 60000, timeout: 10000 }
    );
  });
}

export function PhilippineAddressAutofill({
  provinces,
  disabled,
  onAddressFound,
  onCoordinatesFound,
}: {
  provinces: SearchableSelectOption[];
  disabled: boolean;
  onAddressFound: (address: AutofilledAddress) => void;
  onCoordinatesFound?: (pin: Pick<AutofilledAddress, 'latitude' | 'longitude'>) => void;
}) {
  const queryClient = useQueryClient();
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'error' | 'success';
    message: string;
  } | null>(null);

  const findAddress = async () => {
    if (!navigator.geolocation) {
      setFeedback({
        type: 'error',
        message: 'This browser does not support location access. Enter the address manually.',
      });
      return;
    }
    if (!window.isSecureContext) {
      setFeedback({
        type: 'error',
        message: 'Current location requires a secure connection. Enter the address manually.',
      });
      return;
    }

    setLoading(true);
    setFeedback(null);
    try {
      const position = await getCurrentPosition();
      onCoordinatesFound?.({ latitude: position.coords.latitude, longitude: position.coords.longitude });
      const { latitude, longitude } = position.coords;
      const address = await resolvePhilippineAddress(queryClient, latitude, longitude);
      onAddressFound({ latitude, longitude, ...address });
      const message = !address.barangay
        ? 'Province and city found. Select your barangay and verify the postal code.'
        : !address.postalCode
          ? 'Address found. A postal code was not available; enter it manually if known.'
          : 'Address filled. Please verify it before continuing.';
      setFeedback({ type: 'success', message });
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error
          ? error.message
          : 'Could not look up your location. Try again or enter the address manually.',
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-2 md:flex md:flex-col md:items-end md:text-right">
      <button
        type="button"
        onClick={findAddress}
        disabled={disabled || loading || provinces.length === 0}
        className="inline-flex min-h-11 shrink-0 whitespace-nowrap items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm font-medium hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
      >
        {loading
          ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          : <LocateFixed className="size-4" aria-hidden="true" />}
        {loading ? 'Finding your location…' : 'Use current location'}
      </button>
      <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer">About location lookup</summary>
        <p className="mt-1">
          Your coordinates are sent to OpenStreetMap; results may need review.
          {' '}© <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2"
          >OpenStreetMap contributors</a>.
        </p>
      </details>
      {feedback && (
        <p
          className={`text-sm ${feedback.type === 'error' ? 'text-destructive' : 'text-muted-foreground'}`}
          role={feedback.type === 'error' ? 'alert' : 'status'}
        >
          {feedback.message}
        </p>
      )}
    </div>
  );
}
