"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { replaceRejectedOrderIdAction } from "@/data/actions/commerce-checkout";
import { adminOrdersQueryKey } from "@/data/commerce/admin-orders-client";
import { customerOrdersQueryKey } from "@/data/commerce/customer-query-keys";
import { uploadOrderDocuments } from "@/data/commerce/documents-client";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

export function ReplaceRejectedOrderId({ orderId, documentId, reason }: {
  orderId: string;
  documentId: string;
  reason: string;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();
  const queryClient = useQueryClient();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || busy) return;
    setBusy(true);
    setMessage(undefined);
    try {
      const upload = await uploadOrderDocuments(null, [file]);
      if (upload.error || !upload.documents[0]) {
        setMessage(upload.error ?? "Could not upload your ID.");
        return;
      }
      const result = await replaceRejectedOrderIdAction({
        orderId, documentId, objectPath: upload.documents[0].objectPath,
      });
      if (!result.success) {
        setMessage(result.error);
        return;
      }
      setFile(null);
      if (result.data.warning) toast.warning(result.data.warning);
      else toast.success("Replacement ID submitted for review.");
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
      {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
      <Button type="submit" disabled={!file} loading={busy}>Upload replacement ID</Button>
    </form>
  );
}
