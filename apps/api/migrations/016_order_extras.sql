-- v1.21: DXF, material sheet and cutting layouts are made on request from the order page, not with every design.
alter table order_versions add column if not exists extras jsonb not null default '{}'::jsonb;   -- {"dxf": "running" | "failed: ...", "materials": ...}
