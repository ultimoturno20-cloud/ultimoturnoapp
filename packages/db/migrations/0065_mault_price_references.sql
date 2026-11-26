alter table mault_copies add column if not exists reference_links jsonb not null default '{}';
create index if not exists mault_copies_inventory_reference on mault_copies(business_id,inventory_item_id,applied_at desc) where applied_at is not null;
