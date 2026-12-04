begin;

alter table public.order_documents
  drop constraint order_documents_kind_check,
  add constraint order_documents_kind_check check (kind in ('payment_proof', 'identity', 'selfie')),
  add column face_match_score smallint,
  add column face_match_status text generated always as (
    case when kind = 'selfie' then
      case when face_match_score >= 85 then 'face_verified' else 'manual_review' end
    end
  ) stored,
  add constraint order_documents_face_match_check check (
    (kind = 'selfie' and verification_status = 'pending'
      and (face_match_score is null or face_match_score between 0 and 100))
    or (kind <> 'selfie' and face_match_score is null)
  );

comment on column public.order_documents.face_match_score is
  'Advisory similarity reported by checkout. It never approves an identity document.';

create unique index order_documents_one_selfie_idx
  on public.order_documents (order_id) where kind = 'selfie';

do $migration$
declare
  body text := pg_get_functiondef(
    'public.create_commerce_order(text,text,text,uuid,uuid,text,text,text,text,text,text,text,text,text,text,boolean,boolean,jsonb,jsonb)'::regprocedure
  );
  patch record;
begin
  -- pg_get_functiondef preserves whitespace inside the stored PL/pgSQL body.
  for patch in
    select * from (values
      ('identity counter',
        $re$\mv_identity_count\s+integer\s*;$re$,
        'v_identity_count integer; v_selfie_count integer;'),
      ('document counts',
        $re$count\s*\(\s*\*\s*\)\s+filter\s*\(\s*where\s+value\s*->>\s*'kind'\s*=\s*'identity'\s*\)\s+into\s+v_document_count\s*,\s*v_proof_count\s*,\s*v_identity_count\M$re$,
        $new$count(*) filter (where value->>'kind' = 'identity'),
    count(*) filter (where value->>'kind' = 'selfie')
  into v_document_count, v_proof_count, v_identity_count, v_selfie_count$new$),
      ('e-bike requirement',
        $re$\(\s*v_ebike\s+and\s+v_identity_count\s*<\s*1\s*\)$re$,
        '(v_ebike and (v_identity_count not between 1 and 5 or v_selfie_count <> 1))'),
      ('other order restriction',
        $re$\(\s*not\s+v_ebike\s+and\s+v_identity_count\s*<>\s*0\s*\)$re$,
        '(not v_ebike and (v_identity_count <> 0 or v_selfie_count <> 0))'),
      ('document kind validation',
        $re$\mif\s+v_kind\s+not\s+in\s*\(\s*'payment_proof'\s*,\s*'identity'\s*\)$re$,
        $new$if v_kind = 'selfie' and (
      not (v_document ? 'face_match_score') or (
        jsonb_typeof(v_document->'face_match_score') <> 'null' and (
          jsonb_typeof(v_document->'face_match_score') <> 'number'
          or (v_document->>'face_match_score') !~ '^(100|[0-9]{1,2})$'
        )
      )
    ) then
      raise exception 'The selfie comparison score is invalid.';
    end if;
    if coalesce(v_kind, '') not in ('payment_proof', 'identity', 'selfie')$new$),
      ('document insert',
        $re$\morder_id\s*,\s*kind\s*,\s*object_path\s*,\s*content_type\s*,\s*file_size\s*,\s*uploaded_by\s*\)\s*values\s*\(\s*v_order_id\s*,\s*v_kind\s*,\s*v_path\s*,\s*v_content_type\s*,\s*v_file_size\s*,\s*v_user_id\M$re$,
        $new$order_id, kind, object_path, content_type, file_size, uploaded_by, face_match_score
    ) values (
      v_order_id, v_kind, v_path, v_content_type, v_file_size, v_user_id,
      case when v_kind = 'selfie' then (v_document->>'face_match_score')::smallint end$new$)
    ) as patches(name, pattern, replacement)
  loop
    if regexp_count(body, patch.pattern, 1, 'i') <> 1 then
      raise exception 'Could not safely update checkout identity documents: % does not match the expected function.', patch.name;
    end if;
    body := regexp_replace(body, patch.pattern, patch.replacement, 'i');
  end loop;

  execute body;
end;
$migration$;

-- A replacement ID was not used in the original comparison.
create function public.clear_replaced_id_face_match()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.order_documents
  set face_match_score = null
  where order_id = new.order_id and kind = 'selfie' and face_match_score is not null;
  return new;
end;
$$;

revoke all on function public.clear_replaced_id_face_match() from public, anon, authenticated;

create trigger order_documents_clear_replaced_id_face_match
  after update of object_path on public.order_documents
  for each row when (new.kind = 'identity' and old.object_path is distinct from new.object_path)
  execute function public.clear_replaced_id_face_match();

notify pgrst, 'reload schema';

commit;
