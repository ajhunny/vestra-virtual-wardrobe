-- Vestra Virtual Wardrobe — Supabase Postgres & Storage Schema
-- Run this in your Supabase Dashboard -> SQL Editor

create table if not exists public.wardrobe_items (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists idx_wardrobe_items_user on public.wardrobe_items(user_id);

alter table public.wardrobe_items enable row level security;

drop policy if exists "Users manage their own wardrobe items" on public.wardrobe_items;
create policy "Users manage their own wardrobe items"
  on public.wardrobe_items
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create table if not exists public.wardrobe_outfits (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists idx_wardrobe_outfits_user on public.wardrobe_outfits(user_id);

alter table public.wardrobe_outfits enable row level security;

drop policy if exists "Users manage their own outfits" on public.wardrobe_outfits;
create policy "Users manage their own outfits"
  on public.wardrobe_outfits
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Private Storage bucket for garment photos
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('wardrobe-images', 'wardrobe-images', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "Users read own wardrobe images" on storage.objects;
create policy "Users read own wardrobe images"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'wardrobe-images' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users upload own wardrobe images" on storage.objects;
create policy "Users upload own wardrobe images"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'wardrobe-images' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users update own wardrobe images" on storage.objects;
create policy "Users update own wardrobe images"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'wardrobe-images' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'wardrobe-images' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users delete own wardrobe images" on storage.objects;
create policy "Users delete own wardrobe images"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'wardrobe-images' and (storage.foldername(name))[1] = auth.uid()::text);
