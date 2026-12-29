-- Vestra Virtual Wardrobe — Supabase Postgres Schema
-- Run this in your Supabase Dashboard -> SQL Editor

create table if not exists public.wardrobe_items (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_wardrobe_items_user on public.wardrobe_items(user_id);

alter table public.wardrobe_items enable row level security;

create policy "Users manage their own wardrobe items"
  on public.wardrobe_items
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create table if not exists public.wardrobe_outfits (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_wardrobe_outfits_user on public.wardrobe_outfits(user_id);

alter table public.wardrobe_outfits enable row level security;

create policy "Users manage their own outfits"
  on public.wardrobe_outfits
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
