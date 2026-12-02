-- v1.18: phone app push notifications (Expo push service)
create table if not exists push_tokens (
  token text primary key,
  user_id text references users(id) on delete cascade,
  customer_id int references customers(id) on delete cascade,
  platform text not null default '',
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
create index if not exists push_tokens_user on push_tokens(user_id);
create index if not exists push_tokens_customer on push_tokens(customer_id);
