"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { OrderDocumentReuploaded } from "./OrderDocumentReuploaded";
import { OrderDocumentReview, OrderDocumentStatus } from "./OrderDocumentReview";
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

function SelfieComparison({ document }: { document: OrderDocument }) {
  const matched = document.face_match_status === "face_verified";
  return (
    <div className="space-y-1 text-xs text-muted-foreground">
      <p className="font-semibold text-foreground">
        {matched ? "Automated face match" : "Flagged for manual review"}
        {document.face_match_score !== null && ` · ${document.face_match_score}% similarity`}
      </p>
      {document.reuploaded_at && (
        <div className="flex flex-wrap items-center gap-2">
          <span>Pending review with ID</span>
          <OrderDocumentReuploaded timestamp={document.reuploaded_at} />
        </div>
      )}
      <p>Browser-reported result. Review the selfie and ID together before approving the ID.</p>
    </div>
  );
}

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
          const title = document.kind === "selfie" ? "Selfie" : document.kind === "identity" ? "ID" : "Payment proof";
          return (
            <li key={document.id} className="space-y-2 rounded-lg border p-2">
              <div className="flex items-center justify-between gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="h-auto min-h-10 min-w-0 gap-1.5 whitespace-normal px-2 py-2 text-center sm:px-3"
                  loading={pendingId === document.id}
                  disabled={pendingId !== null}
                  onClick={() => void openDocument(document, title)}
                >
                  <Eye
                    className="hidden sm:flex size-4 shrink-0"
                    aria-hidden="true"
                  />
                  View {title === "ID" ? title : title.toLowerCase()}
                </Button>
                {document.kind !== "selfie" && <OrderDocumentStatus status={document.verification_status} />}
              </div>
              {document.kind === "selfie"
                ? <SelfieComparison document={document} />
                : document.verification_status !== "approved" && (
                  <OrderDocumentReview key={document.created_at} document={document} canReview={canReview} onReviewed={onReviewed} showStatus={false} />
                )}
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted-foreground">
        Verify required IDs and payment proof before confirming.
      </p>
      {preview && previewDocument && (
        <OrderDocumentPreview {...preview} onClose={() => setPreview(null)}
          review={previewDocument.kind === "selfie"
            ? <SelfieComparison document={previewDocument} />
            : <OrderDocumentReview document={previewDocument} canReview={canReview} onReviewed={onReviewed} />} />
      )}
    </section>
  );
}
