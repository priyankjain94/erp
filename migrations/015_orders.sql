-- v1.19: client orders. A floor plan + proposal form makes an order with a fixed code (MMS-YYMM-NNNN) that follows the
-- client through lead, quotation, project and installation. Each design is a version (V1, V2 ...); nothing is overwritten.
create table if not exists orders (
  id bigserial primary key,
  code text not null unique,
  client_name text not null,
  phone text not null default '',
  city text not null default '',
  address text not null default '',
  lead_id text references leads(id) on delete set null,
  project_id text references projects(id) on delete set null,
  created_by text references users(id),
  form jsonb not null default '{}'::jsonb,
  plan_ref text not null,
  plan_name text not null default '',
  status text not null default 'designing',   -- designing | ready | failed | needs_key
  current_version int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists orders_created on orders(created_at desc);
create index if not exists orders_lead on orders(lead_id);
create table if not exists order_versions (
  id bigserial primary key,
  order_id bigint not null references orders(id) on delete cascade,
  version int not null,
  status text not null default 'queued',      -- queued | running | ready | failed | needs_key
  request text not null default '',           -- what the team asked to change (V2 onward)
  step text not null default '',              -- what the designer is doing now, shown while it runs
  job jsonb,
  summary text not null default '',
  walls jsonb not null default '[]'::jsonb,
  questions jsonb not null default '[]'::jsonb,
  pdf_ref text, dxf_ref text, xlsx_ref text, layouts_ref text,
  quote_id int references quotes(id) on delete set null,
  quote jsonb,
  panel_cost numeric(12,2),
  error text not null default '',
  turns int not null default 0,
  tokens jsonb not null default '{}'::jsonb,
  cost_usd numeric(10,4) not null default 0,
  created_by text references users(id),
  created_at timestamptz not null default now(),
  started_at timestamptz, finished_at timestamptz,
  unique (order_id, version)
);
create table if not exists order_events (
  id bigserial primary key,
  order_id bigint not null references orders(id) on delete cascade,
  text text not null,
  by_id text,
  created_at timestamptz not null default now()
);
create index if not exists order_events_order on order_events(order_id, id);
alter table leads add column if not exists order_code text;
alter table projects add column if not exists order_code text;
