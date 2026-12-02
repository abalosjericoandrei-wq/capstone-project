"use client";

import { prepareAdminFormSave } from '@/components/admin/admin-edit-form-state';
import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Textarea } from "@/components/ui/Textarea";
import { reviewOrderDocumentAction } from "@/data/actions/order-documents";
import { customerOrdersQueryKey, customerOrderPaymentQueryKey } from "@/data/commerce/customer-query-keys";
import type { StaffOrder } from "@/data/commerce/admin-orders";

const statuses = {
  pending: ["Pending review", "bg-muted text-muted-foreground"],
  approved: ["Approved", "bg-teal-100 text-teal-900"],
  rejected: ["Rejected", "bg-destructive/10 text-destructive"],
};

export function OrderDocumentReview({ document, canReview, onReviewed }: {
  document: StaffOrder["documents"][number];
  canReview: boolean;
  onReviewed: () => void;
}) {
  const editForm = useRef<HTMLFormElement>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const queryClient = useQueryClient();
  const status = document.verification_status;
  const label = document.kind === "identity" ? "Valid ID" : "Payment proof";
  const presets = [
    "Blurry or unreadable image",
    "Name or details do not match",
    ...(document.kind === "payment_proof" ? ["Wrong amount or reference number", "Incomplete screenshot"] : []),
  ];

  async function review(next: "approved" | "rejected") {
    const markSaved = prepareAdminFormSave(editForm.current);
    setBusy(true);
    setError(undefined);
    try {
      const result = await reviewOrderDocumentAction({
        documentId: document.id,
        uploadedAt: document.created_at,
        decision: next === "rejected" ? { status: next, reason } : { status: next },
      });
      if (!result.success) {
        setError(result.error);
        return;
      }
      markSaved();
      setRejecting(false);
      setReason("");
      onReviewed();
      void queryClient.invalidateQueries({ queryKey: customerOrdersQueryKey });
      void queryClient.invalidateQueries({ queryKey: customerOrderPaymentQueryKey });
      toast.success(next === "approved" ? "Document approved." : "Document rejected.");
    } catch {
      setError("Could not review this document. Refresh the order before retrying.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2 py-1 text-xs font-medium ${statuses[status][1]}`}>{statuses[status][0]}</span>
        {canReview && (
          <>
            <Button type="button" size="sm" variant="outline" disabled={busy || status === "approved"} onClick={() => void review("approved")}>Approve</Button>
            <Button type="button" size="sm" variant="outline" className="text-destructive" disabled={busy || status === "rejected"} onClick={() => {
              setError(undefined);
              setRejecting(true);
            }}>Reject</Button>
          </>
        )}
      </div>
      {document.rejection_reason && <p className="whitespace-pre-wrap break-words text-sm text-destructive">{document.rejection_reason}</p>}
      {!rejecting && error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {rejecting && canReview && (
        <Modal open title={`Reject ${label.toLowerCase()}?`} onClose={() => { if (!busy) { setReason(""); setRejecting(false); } }}
          footer={<div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" disabled={busy} data-admin-cancel onClick={() => { setReason(""); setRejecting(false); }}>Go back</Button>
            <Button type="button" variant="destructive" loading={busy} disabled={reason.trim().length < 3} onClick={() => void review("rejected")}>Confirm rejection</Button>
          </div>}>
          <form data-admin-edit ref={editForm} className="space-y-3" onSubmit={(event) => { event.preventDefault(); if (!busy && reason.trim().length >= 3) void review("rejected"); }}>
            <p className="text-sm text-muted-foreground">The customer will see this reason and can upload a replacement.</p>
            <div className="flex flex-wrap gap-2">
              {presets.map((preset) => <Button key={preset} type="button" variant="outline" size="sm" disabled={busy} onClick={() => setReason(preset)}>{preset}</Button>)}
            </div>
            <Textarea label="Rejection reason" required maxLength={1500} value={reason} disabled={busy}
              onChange={(event) => setReason(event.target.value)} />
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          </form>
        </Modal>
      )}
    </div>
  );
}
