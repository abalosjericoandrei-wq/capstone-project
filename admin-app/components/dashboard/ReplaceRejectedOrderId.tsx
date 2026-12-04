"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { replaceRejectedOrderIdAction } from "@/data/actions/commerce-checkout";
import { adminOrdersQueryKey } from "@/data/commerce/admin-orders-client";
import { customerOrdersQueryKey } from "@/data/commerce/customer-query-keys";
import { uploadOrderDocuments } from "@/data/commerce/documents-client";
import { CheckoutCameraCapture } from "@/components/checkout/CheckoutCameraCapture";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

export function ReplaceRejectedOrderId({ orderId, documentId, reason, hasSelfie }: {
  orderId: string;
  documentId: string;
  reason: string;
  hasSelfie: boolean;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [selfie, setSelfie] = useState<File | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();
  const queryClient = useQueryClient();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || busy || cameraOpen) return;
    setBusy(true);
    setMessage(undefined);
    try {
      const upload = await uploadOrderDocuments(null, [file], selfie ? { file: selfie, score: null } : null);
      const uploadedSelfie = upload.documents.find(({ kind }) => kind === "selfie");
      if (upload.error || !upload.documents[0]) {
        setMessage(upload.error ?? "Could not upload your ID.");
        return;
      }
      const result = await replaceRejectedOrderIdAction({
        orderId, documentId, objectPath: upload.documents[0].objectPath, selfiePath: uploadedSelfie?.objectPath,
      });
      if (!result.success) {
        setMessage(result.error);
        return;
      }
      setFile(null);
      setSelfie(null);
      if (result.data.warning) toast.warning(result.data.warning);
      else toast.success(selfie ? "Replacement ID and selfie submitted for review." : "Replacement ID submitted for review.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: customerOrdersQueryKey }),
        queryClient.invalidateQueries({ queryKey: adminOrdersQueryKey }),
      ]);
    } catch {
      setMessage("Could not confirm the replacement. Refresh the order before retrying.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-destructive/30 bg-card p-4">
      <div role="alert">
        <h2 className="font-semibold text-destructive">Valid ID rejected</h2>
        <p className="mt-1 whitespace-pre-wrap break-words text-sm">{reason}</p>
      </div>
      <Input label="Replacement ID" type="file" accept="image/jpeg,image/png,image/webp"
        helperText="JPG, PNG, or WebP, up to 5 MB." required disabled={busy}
        onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
      {hasSelfie && (
        cameraOpen ? (
          <CheckoutCameraCapture mode="selfie" onClose={() => setCameraOpen(false)}
            onCapture={(captured) => { setSelfie(captured); setCameraOpen(false); }} />
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={() => setCameraOpen(true)}>
              {selfie ? "Retake replacement selfie" : "Capture replacement selfie (optional)"}
            </Button>
            {selfie && <p role="status" className="text-sm">Replacement selfie captured</p>}
          </div>
        )
      )}
      {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
      <Button type="submit" disabled={!file || cameraOpen} loading={busy}>Upload replacement ID</Button>
    </form>
  );
}
