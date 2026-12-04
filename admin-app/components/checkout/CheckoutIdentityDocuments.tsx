"use client";

import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Camera, FileImage, Plus } from "lucide-react";
import { CheckoutCameraCapture } from "@/components/checkout/CheckoutCameraCapture";
import { Button } from "@/components/ui/Button";
import {
  isOrderDocumentImage,
  orderDocumentImageAccept,
  type CheckoutSelfie,
} from "@/data/commerce/documents-client";
import type { resolveCheckoutIdAddress } from "@/data/commerce/checkout-id-address";
import { checkoutFaceStatus } from "@/lib/checkout-face-status";

type ScannedAddress = NonNullable<
  Awaited<ReturnType<typeof resolveCheckoutIdAddress>>
>;

function IdentityThumbnail({
  file,
  number,
  onRemove,
}: {
  file: File;
  number: number;
  onRemove: () => void;
}) {
  const image = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const preview = image.current;
    if (!preview) return;
    const url = URL.createObjectURL(file);
    preview.src = url;
    return () => {
      preview.removeAttribute("src");
      URL.revokeObjectURL(url);
    };
  }, [file]);

  return (
    <li className="min-w-0 overflow-hidden rounded-lg border bg-background">
      {/* eslint-disable-next-line @next/next/no-img-element -- Local, temporary identity document preview. */}
      <img
        ref={image}
        alt=""
        className="aspect-[1.586/1] w-full bg-secondary object-contain"
      />
      <div className="flex flex-wrap items-center justify-between gap-1 px-2 py-1">
        <span className="text-xs font-semibold">ID #{number}</span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onRemove}
          aria-label={"Remove ID #" + number}
        >
          Remove
        </Button>
      </div>
    </li>
  );
}

const idModes = [
  { value: "camera", label: "Scan with camera" },
  { value: "upload", label: "Upload photo" },
] as const;

const pendingBadge =
  "rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold text-secondary-foreground";
const completeBadge =
  "rounded-full bg-accent px-2.5 py-1 text-xs font-semibold text-accent-foreground";

export function CheckoutIdentityDocuments({
  files,
  showRequiredErrors,
  onFilesChange,
  selfie,
  onSelfieChange,
  onAddressRead,
  error,
}: {
  files: File[];
  showRequiredErrors: boolean;
  onFilesChange: (files: File[]) => void;
  selfie: CheckoutSelfie | null;
  onSelfieChange: (selfie: CheckoutSelfie | null) => void;
  onAddressRead: (address: ScannedAddress) => boolean;
  error?: string;
}) {
  const queryClient = useQueryClient();
  const idModeName = useId();
  const uploadInput = useRef<HTMLInputElement>(null);
  const [idMode, setIdMode] = useState<"camera" | "upload">("camera");
  const [addingSide, setAddingSide] = useState(false);
  const scan = useRef<AbortController | null>(null);
  const comparison = useRef<AbortController | null>(null);
  const [camera, setCamera] = useState<"id" | "selfie" | null>(null);
  const [comparing, setComparing] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [fileError, setFileError] = useState("");
  useEffect(
    () => () => {
      scan.current?.abort();
      comparison.current?.abort();
    },
    [],
  );

  function resetSelfie() {
    comparison.current?.abort();
    setComparing(false);
    onSelfieChange(null);
  }

  async function addFiles(added: File[]) {
    if (!added.length) return;
    if (files.length + added.length > 5) {
      setFileError("You can attach up to five ID images.");
      return;
    }
    if (!added.every(isOrderDocumentImage)) {
      setFileError("Use JPG, PNG, or WebP files no larger than 5 MB each.");
      return;
    }

    setFileError("");
    resetSelfie();
    const nextFiles = [...files, ...added];
    onFilesChange(nextFiles);
    setAddingSide(false);
    scan.current?.abort();
    const controller = new AbortController();
    scan.current = controller;
    setFeedback("Reading the address on your ID…");
    try {
      const { scanCheckoutIdAddress } =
        await import("@/data/commerce/checkout-id-ocr");
      const address = await scanCheckoutIdAddress(
        nextFiles,
        queryClient,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setFeedback(
        address
          ? onAddressRead(address)
            ? ""
            : "The scanned address already matches the available address fields."
          : "We could not read an address. Tip: Make sure the address side of your ID is well-lit and flat, or enter it below.",
      );
    } catch {
      if (!controller.signal.aborted)
        setFeedback(
          "Address scanning is unavailable. You can enter your address below.",
        );
    }
  }

  function upload(event: ChangeEvent<HTMLInputElement>) {
    const added = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    void addFiles(added);
  }

  function removeFile(index: number) {
    scan.current?.abort();
    resetSelfie();
    setCamera(null);
    setFeedback("");
    setFileError("");
    onFilesChange(files.filter((_, position) => position !== index));
  }

  async function checkSelfie(file: File) {
    setCamera(null);
    resetSelfie();
    if (!isOrderDocumentImage(file)) {
      setFileError("Could not save this selfie. Capture it again.");
      return;
    }

    setFileError("");
    const controller = new AbortController();
    comparison.current = controller;
    setComparing(true);
    const timeout = AbortSignal.timeout(30000);
    const signal = AbortSignal.any([timeout, controller.signal]);
    const expired = new Promise<null>((resolve) => {
      signal.addEventListener("abort", () => resolve(null), { once: true });
    });
    let score: number | null = null;
    try {
      score = await Promise.race([
        import("@/data/commerce/checkout-face-comparison").then(
          ({ compareCheckoutFaces }) =>
            compareCheckoutFaces(files, file, signal),
        ),
        expired,
      ]);
    } catch {
      // If a comparison cannot be completed, staff can review the photos.
    }
    if (controller.signal.aborted) return;
    setComparing(false);
    onSelfieChange({ file, score });
  }

  const matched =
    selfie && checkoutFaceStatus(selfie.score) === "face_verified";

  return (
    <section
      aria-labelledby="checkout-identity-heading" tabIndex={-1} className="scroll-mt-32 space-y-4 rounded-xl border bg-card p-5 sm:p-6"
    >
      <h2 id="checkout-identity-heading" className="text-lg font-semibold">
        Valid ID document(s)
      </h2>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">1. Government ID</h3>
          <span
            role="status"
            className={files.length ? completeBadge : pendingBadge}
          >
            {files.length ? "Added" : "Pending"}
          </span>
        </div>
        {showRequiredErrors && !files.length && (
          <p role="alert" className="text-sm text-destructive">Scan or upload at least one government ID image.</p>
        )}
        <p className="text-sm text-muted-foreground">
          Provide the front of your ID (and the back if your address is on the
          back).
        </p>
        {files.length > 0 && (
          <ul
            className="grid grid-cols-2 gap-2 sm:grid-cols-3"
            aria-label="Selected ID images"
          >
            {files.map((file, index) => (
              <IdentityThumbnail
                key={index}
                file={file}
                number={index + 1}
                onRemove={() => removeFile(index)}
              />
            ))}
          </ul>
        )}
        {files.length < 5 && (addingSide || !files.length) && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <fieldset className="grid min-w-0 flex-1 grid-cols-2 gap-1 rounded-xl bg-secondary p-1">
                <legend className="sr-only">Government ID method</legend>
                {idModes.map(({ value, label }) => (
                  <label key={value} className="min-w-0 cursor-pointer">
                    <input
                      type="radio"
                      name={idModeName}
                      checked={idMode === value}
                      className="peer sr-only"
                      onChange={() => {
                        setIdMode(value);
                        setCamera(null);
                      }}
                    />
                    <span
                      className="flex min-h-11 items-center justify-center rounded-lg px-1.5 text-center text-xs font-semibold
                      text-secondary-foreground peer-checked:bg-primary-action peer-checked:text-primary-foreground
                      peer-focus-visible:ring-2 peer-focus-visible:ring-ring sm:text-sm"
                    >
                      {label}
                    </span>
                  </label>
                ))}
              </fieldset>
              {files.length > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  className="shrink-0"
                  onClick={() => {
                    setCamera(null);
                    setAddingSide(false);
                  }}
                >
                  Cancel
                </Button>
              )}
            </div>
            {idMode === "camera" ? (
              camera === "id" ? (
                <CheckoutCameraCapture
                  key="id"
                  mode="id"
                  onClose={() => setCamera(null)}
                  onCapture={(file) => {
                    setCamera(null);
                    void addFiles([file]);
                  }}
                />
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCamera("id")}
                  className="flex items-center gap-2"
                >
                  <Camera className="size-4" aria-hidden="true" />
                  Start ID camera
                </Button>
              )
            ) : (
              <div
                className="rounded-xl border border-dashed border-border bg-background px-3 py-4 text-center"
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  void addFiles(Array.from(event.dataTransfer.files));
                }}
              >
                <input
                  ref={uploadInput}
                  type="file"
                  multiple
                  accept={orderDocumentImageAccept}
                  aria-label="Upload ID images"
                  hidden
                  onChange={upload}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => uploadInput.current?.click()}
                >
                  <FileImage className="size-4" aria-hidden="true" /> Choose ID
                  photos
                </Button>
                <p className="mt-2 text-xs text-muted-foreground">
                  Or drop JPG, PNG, or WebP images here. Up to 5 MB each.
                </p>
              </div>
            )}
          </div>
        )}
        {files.length > 0 && files.length < 5 && !addingSide && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setCamera(null);
              setAddingSide(true);
            }}
          >
            <Plus className="size-4" aria-hidden="true" /> Add another side
          </Button>
        )}
        {feedback && (
          <p className="text-sm text-muted-foreground" role="status">
            {feedback}
          </p>
        )}
      </div>
      <div className="space-y-3 border-t pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">2. Live Selfie</h3>
          <span
            role="status"
            className={matched ? completeBadge : pendingBadge}
          >
            {matched
              ? "Verified"
              : selfie
                ? "Flagged for Manual Review"
                : "Pending"}
          </span>
        </div>
        {showRequiredErrors && !selfie && (
          <p role="alert" className="text-sm text-destructive">Capture a live selfie before placing your order.</p>
        )}
        {camera === "selfie" ? (
          <CheckoutCameraCapture
            key="selfie"
            mode="selfie"
            onClose={() => setCamera(null)}
            onCapture={checkSelfie}
          />
        ) : (
          <Button
            type="button"
            variant="outline"
            disabled={!files.length || comparing}
            onClick={() => {
              setAddingSide(false);
              setCamera("selfie");
            }}
            className="flex items-center gap-2"
          >
            <Camera className="size-4" aria-hidden="true" />{" "}
            {selfie ? "Retake selfie" : "Start selfie camera"}
          </Button>
        )}
        <p className="text-sm text-muted-foreground">
          Your browser compares the selfie with the ID portrait. Staff reviews
          both images after you place the order.
        </p>
        {comparing && (
          <p role="status" className="text-sm text-muted-foreground">
            Comparing the photos…
          </p>
        )}
        {selfie && selfie.score !== null && (
          <p className="text-sm">Similarity: {selfie.score}%</p>
        )}
      </div>
      <p className="text-xs leading-5 text-muted-foreground">
        Data Privacy Act (RA 10173): By submitting your order, you agree that
        your ID and selfie images are collected solely for order or installment
        verification.
      </p>
      {(fileError || error) && (
        <p className="text-sm text-destructive" role="alert">
          {fileError || error}
        </p>
      )}
    </section>
  );
}
