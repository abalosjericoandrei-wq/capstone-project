begin;

-- Keep historical zero-cost receipts readable. Enforce a positive cost on new rows.
alter table public.inventory_receipt_items
  add constraint inventory_receipt_items_positive_supplier_cost
  check (supplier_unit_cost_minor > 0) not valid;

commit;
