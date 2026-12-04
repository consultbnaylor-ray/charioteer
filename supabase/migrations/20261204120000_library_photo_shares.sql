-- Library photos can sit unshared. Not applied to the live project.
-- Apply only after review. Do not run this against production from the app.
--
-- A photo in buddy_photos is the person's own library file. It is private
-- until a row in buddy_photo_recipients names a buddy. Shares are added and
-- removed later with set_buddy_photo_shares. Removing a share row is the
-- revoke: the feed, the read policy, and storage all stop allowing that buddy.
-- The bucket stays private. A buddy link is a short-lived signed URL.
--
-- Gratitude can point at that same file. gratitude_photos.library_photo_id
-- is set, and storage_path is the library path. The bytes are not copied
-- into gratitude-photos. Deleting the library photo removes that diary
-- photo row. Deleting the diary photo does not remove the library file.
--
-- export_my_data already stores gratitude_photos and buddy_photos with
-- to_jsonb, so library_photo_id is included once this column exists.
-- Account deletion already removes the buddy-photos folder, which is the
-- only copy of a referenced file.

alter table public.gratitude_photos
  add column if not exists library_photo_id uuid references public.buddy_photos (id) on delete cascade;

create index if not exists gratitude_photos_library_photo_idx
  on public.gratitude_photos (library_photo_id)
  where library_photo_id is not null;

alter table public.gratitude_photos drop constraint if exists gratitude_photos_path_owner;

alter table public.gratitude_photos add constraint gratitude_photos_path_owner check (
  (
    library_photo_id is null
    and storage_path = user_id::text || '/' || id::text || '.jpg'
  )
  or (
    library_photo_id is not null
    and storage_path = user_id::text || '/' || library_photo_id::text || '.jpg'
  )
);

comment on column public.gratitude_photos.library_photo_id is
  'When set, this diary photo is the library file. The bytes are not copied.';

create or replace function public.gratitude_library_photo_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  owner uuid;
begin
  if new.library_photo_id is null then
    return new;
  end if;
  if auth.uid() is distinct from new.user_id then
    raise exception 'Could not store that photo.';
  end if;
  select p.owner_id into owner
  from public.buddy_photos p
  where p.id = new.library_photo_id;
  if owner is distinct from new.user_id then
    raise exception 'Could not store that photo.';
  end if;
  return new;
end;
$$;

revoke all on function public.gratitude_library_photo_guard() from public, anon, authenticated;

drop trigger if exists gratitude_library_photo_guard on public.gratitude_photos;
create trigger gratitude_library_photo_guard
  before insert or update on public.gratitude_photos
  for each row execute function public.gratitude_library_photo_guard();

grant select (library_photo_id) on public.gratitude_photos to authenticated;
grant insert (library_photo_id) on public.gratitude_photos to authenticated;

-- An empty recipient list is a private library photo. A non-empty list that
-- names nobody still connected is refused, and the old shares are left as they are.
create or replace function public.create_buddy_photo(photo uuid, caption text, recipients uuid[], allow_save boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  clean text;
  chosen uuid;
  kept uuid[] := '{}';
  recent_day integer;
  recent_burst integer;
  asked integer;
begin
  if uid is null then
    raise exception 'Sign in first.';
  end if;
  if photo is null then
    raise exception 'Choose a photo first.';
  end if;
  if not public.buddy_is_adult(uid) then
    raise exception 'Confirm you are 18 or over first.';
  end if;
  clean := btrim(coalesce(caption, ''));
  if char_length(clean) > 140 then
    raise exception 'Keep the caption to 140 characters.';
  end if;
  if exists (select 1 from public.buddy_photos where id = photo) then
    raise exception 'Choose a photo first.';
  end if;
  select count(*) into recent_day
  from public.buddy_photos
  where owner_id = uid
    and created_at > now() - interval '1 day';
  if recent_day >= 20 then
    raise exception 'Too many photos today.';
  end if;
  select count(*) into recent_burst
  from public.buddy_photos
  where owner_id = uid
    and created_at > now() - interval '10 minutes';
  if recent_burst >= 6 then
    raise exception 'Too many photos in a short time.';
  end if;

  asked := coalesce(cardinality(recipients), 0);
  if asked > 30 then
    raise exception 'Choose fewer buddies.';
  end if;

  if recipients is not null then
    foreach chosen in array recipients loop
      if chosen is null or chosen = uid then
        continue;
      end if;
      if chosen = any(kept) then
        continue;
      end if;
      if not public.buddy_is_adult(chosen) then
        continue;
      end if;
      if public.buddy_pair_blocked(uid, chosen) then
        continue;
      end if;
      if not public.accepted_buddy_pair(uid, chosen) then
        continue;
      end if;
      kept := kept || chosen;
    end loop;
  end if;

  if asked > 0 and cardinality(kept) = 0 then
    raise exception 'Choose a buddy who is still connected.';
  end if;

  insert into public.buddy_photos (id, owner_id, caption, storage_path, allow_save)
  values (photo, uid, clean, uid::text || '/' || photo::text || '.jpg', coalesce(allow_save, true));

  if cardinality(kept) > 0 then
    insert into public.buddy_photo_recipients (photo_id, buddy_id)
    select photo, buddy_id
    from unnest(kept) as buddy_id;
  end if;

  return jsonb_build_object('id', photo, 'recipients', to_jsonb(kept));
end;
$$;

revoke all on function public.create_buddy_photo(uuid, text, uuid[], boolean) from public, anon, authenticated;
grant execute on function public.create_buddy_photo(uuid, text, uuid[], boolean) to authenticated;

-- Replaces the share list. An empty list leaves the photo private.
-- Rows that are not in the new list are deleted, so a buddy loses access immediately.
create or replace function public.set_buddy_photo_shares(photo uuid, recipients uuid[], allow_save boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  chosen uuid;
  kept uuid[] := '{}';
  asked integer;
  save_flag boolean := coalesce(allow_save, true);
begin
  if uid is null then
    raise exception 'Sign in first.';
  end if;
  if photo is null then
    raise exception 'Choose a photo first.';
  end if;
  if not exists (
    select 1 from public.buddy_photos
    where id = photo and owner_id = uid
  ) then
    raise exception 'Choose a photo first.';
  end if;

  asked := coalesce(cardinality(recipients), 0);
  if asked > 30 then
    raise exception 'Choose fewer buddies.';
  end if;

  if recipients is not null then
    foreach chosen in array recipients loop
      if chosen is null or chosen = uid then
        continue;
      end if;
      if chosen = any(kept) then
        continue;
      end if;
      if not public.buddy_is_adult(chosen) then
        continue;
      end if;
      if public.buddy_pair_blocked(uid, chosen) then
        continue;
      end if;
      if not public.accepted_buddy_pair(uid, chosen) then
        continue;
      end if;
      kept := kept || chosen;
    end loop;
  end if;

  if asked > 0 and cardinality(kept) = 0 then
    raise exception 'Choose a buddy who is still connected.';
  end if;

  delete from public.buddy_photo_recipients
  where photo_id = photo;

  if cardinality(kept) > 0 then
    insert into public.buddy_photo_recipients (photo_id, buddy_id)
    select photo, buddy_id
    from unnest(kept) as buddy_id;
  end if;

  update public.buddy_photos
  set allow_save = save_flag
  where id = photo
    and owner_id = uid;

  return jsonb_build_object('id', photo, 'recipients', to_jsonb(kept));
end;
$$;

revoke all on function public.set_buddy_photo_shares(uuid, uuid[], boolean) from public, anon, authenticated;
grant execute on function public.set_buddy_photo_shares(uuid, uuid[], boolean) to authenticated;

comment on function public.set_buddy_photo_shares(uuid, uuid[], boolean) is
  'Owner replaces who can see a library photo. An empty list means only the owner. Deleted share rows revoke access.';

-- Direct reads, as well as the functions. A revoked buddy has no share row, so this is false.
create or replace function public.buddy_photo_share_visible(photo uuid, buddy uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select (select auth.uid()) is not null
    and (
      buddy = (select auth.uid())
      or exists (
        select 1
        from public.buddy_photos p
        where p.id = photo
          and p.owner_id = (select auth.uid())
      )
    );
$$;

revoke all on function public.buddy_photo_share_visible(uuid, uuid) from public, anon, authenticated;
grant execute on function public.buddy_photo_share_visible(uuid, uuid) to authenticated;

revoke all on function public.buddy_photo_visible(uuid) from public, anon;
grant execute on function public.buddy_photo_visible(uuid) to authenticated;

alter table public.buddy_photos enable row level security;
alter table public.buddy_photo_recipients enable row level security;

drop policy if exists buddy_photos_select on public.buddy_photos;
create policy buddy_photos_select on public.buddy_photos
  for select to authenticated
  using ((select public.buddy_photo_visible(id)));

drop policy if exists buddy_photo_recipients_select on public.buddy_photo_recipients;
create policy buddy_photo_recipients_select on public.buddy_photo_recipients
  for select to authenticated
  using ((select public.buddy_photo_share_visible(photo_id, buddy_id)));

grant select (id, owner_id, caption, storage_path, created_at, published_at, allow_save)
  on public.buddy_photos to authenticated;
grant select (photo_id, buddy_id, hidden_at)
  on public.buddy_photo_recipients to authenticated;

comment on policy buddy_photos_select on public.buddy_photos is
  'The owner, or a buddy named on a current share. Nothing here is public.';

-- Storage follows the same rule. A removed share row fails can_read_buddy_photo.
drop policy if exists buddy_photos_storage_read on storage.objects;
create policy buddy_photos_storage_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'buddy-photos'
    and name not like '%..%'
    and public.can_read_buddy_photo(name)
  );

comment on policy buddy_photos_storage_read on storage.objects is
  'The owner, or a buddy with a current share. Deleting that share row blocks the next read. The bucket stays private.';

update storage.buckets
set public = false
where id = 'buddy-photos';
