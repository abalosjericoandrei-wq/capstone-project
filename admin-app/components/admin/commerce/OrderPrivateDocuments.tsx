"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { OrderDocumentReview } from "./OrderDocumentReview";
import { Eye } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { getOrderDocumentPreviewAction } from "@/data/actions/order-documents";
import type { StaffOrder } from "@/data/commerce/admin-orders";

const OrderDocumentPreview = dynamic(() =>
  import("./OrderDocumentPreview").then(
    (module) => module.OrderDocumentPreview,
  ),
);

type OrderDocument = StaffOrder["documents"][number];

export function OrderPrivateDocuments({
  documents, canReview, onReviewed,
}: {
  documents: OrderDocument[];
  canReview: boolean;
  onReviewed: () => void;
}) {
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [preview, setPreview] = useState<{
    documentId: string;
    uploadedAt: string;
    title: string;
    url: string;
    contentType: string | null;
  } | null>(null);

  const previewDocument = documents.find((document) => document.id === preview?.documentId && document.created_at === preview.uploadedAt);
  if (!documents.length) return null;

  async function openDocument(document: OrderDocument, title: string) {
    setPendingId(document.id);
    try {
      const result = await getOrderDocumentPreviewAction(document.id, document.created_at);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      setPreview({
        documentId: document.id,
        uploadedAt: document.created_at,
        title,
        url: result.data,
        contentType: document.content_type,
      });
    } catch {
      toast.error("Could not open this private document.");
    } finally {
      setPendingId(null);
    }
  }

  return (
    <section className="min-w-0 space-y-2 rounded-xl border border-border/60 bg-background/60 p-4">
      <h3 className="text-sm font-semibold">Private documents</h3>
      <ul className="space-y-2">
        {documents.map((document) => {
          const title = document.kind === "identity" ? "ID" : "Payment proof";
          return (
            <li key={document.id} className="space-y-2 rounded-lg border p-2">
              <Button
                type="button"
                variant="outline"
                className="h-auto min-h-10 w-full gap-1.5 whitespace-normal px-2 py-2 text-center sm:w-auto sm:px-3"
                loading={pendingId === document.id}
                disabled={pendingId !== null}
                onClick={() => void openDocument(document, title)}
              >
                <Eye
                  className="hidden sm:flex size-4 shrink-0"
                  aria-hidden="true"
                />
                {document.kind === "identity"
                  ? "View ID"
                  : "View payment proof"}
              </Button>
              <OrderDocumentReview key={document.created_at} document={document} canReview={canReview} onReviewed={onReviewed} />
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted-foreground">
        Verify required IDs and payment proof before confirming.
      </p>
      {preview && previewDocument && (
        <OrderDocumentPreview {...preview} onClose={() => setPreview(null)}
          review={<OrderDocumentReview document={previewDocument} canReview={canReview} onReviewed={onReviewed} />} />
      )}
    </section>
  );
}
