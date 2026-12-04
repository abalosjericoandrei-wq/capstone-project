begin;

create function public.guard_rejected_order_document_review()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.kind in ('identity', 'payment_proof')
    and old.verification_status = 'rejected'
    and new.verification_status = 'approved'
    and new.object_path = old.object_path then
    raise sqlstate 'PT400' using message = 'The customer must upload a replacement before this document can be approved.';
  end if;
  return new;
end;
$$;

create trigger order_documents_guard_rejected_review
  before update of verification_status on public.order_documents
  for each row execute function public.guard_rejected_order_document_review();

commit;
