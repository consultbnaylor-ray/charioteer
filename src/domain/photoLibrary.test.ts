import { readFileSync } from 'node:fs';

import { describe, expect, it, vi } from 'vitest';

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async () => null,
    setItem: async () => undefined,
    removeItem: async () => undefined,
  },
}));

import { DemoRepository } from '@/data/demo-repository';
import { DEMO_PASSWORD, PEOPLE } from '@/data/demo-seed';
import { referencesLibraryFile } from '@/domain/gratitudePhotos';
import { queuedShareLines, toggleBuddyId } from '@/domain/sharedPhotos';

async function signedIn(): Promise<DemoRepository> {
  const repo = new DemoRepository();
  await new Promise<void>((resolve) => {
    if (repo.getSnapshot().ready) {
      resolve();
      return;
    }
    const stop = repo.subscribe(() => {
      if (!repo.getSnapshot().ready) return;
      stop();
      resolve();
    });
  });
  await repo.signIn('alex.hart@example.com', DEMO_PASSWORD);
  return repo;
}

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);

describe('library photos', () => {
  it('treats a diary row as a reference when the file name is not its own id', () => {
    expect(referencesLibraryFile({
      id: '11111111-1111-4111-8111-111111111111',
      storagePath: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1/11111111-1111-4111-8111-111111111111.jpg',
    })).toBe(false);
    expect(referencesLibraryFile({
      id: '22222222-2222-4222-8222-222222222222',
      storagePath: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1/11111111-1111-4111-8111-111111111111.jpg',
    })).toBe(true);
  });

  it('builds the queued lines from the real names', () => {
    expect(queuedShareLines({ buddyNames: ['Corine', 'Paul'], source: 'camera' })).toEqual([
      'Sent to Corine and Paul.',
      'Saved to your library.',
    ]);
    expect(queuedShareLines({ buddyNames: ['Corine', 'Paul'], source: 'camera', photosSaved: true })).toEqual([
      'Sent to Corine and Paul.',
      'Saved to Photos and your library.',
    ]);
    expect(queuedShareLines({ buddyNames: [], source: 'library' })).toEqual(['Saved to your library.']);
    expect(toggleBuddyId(['a'], 'a')).toEqual([]);
    expect(toggleBuddyId(['a'], 'b')).toEqual(['a', 'b']);
  });

  it('keeps an unshared photo, then adds and removes buddies without a second file', async () => {
    const repo = await signedIn();
    const userId = repo.getSnapshot().profile?.id ?? '';
    const id = '11111111-1111-4111-8111-111111111111';
    await repo.sendSharedPhoto({
      caption: 'Lane',
      bytes: jpeg,
      previewUri: 'file:///lane.jpg',
      buddyIds: [],
      allowSave: true,
      photoId: id,
    });
    const stored = (await repo.listSharedPhotos()).find((row) => row.id === id);
    expect(stored?.buddyIds).toEqual([]);
    expect(stored?.mine).toBe(true);

    await repo.linkLibraryPhotoToGratitude({ libraryPhotoId: id, caption: 'Lane', previewUri: 'file:///lane.jpg' });
    await repo.linkLibraryPhotoToGratitude({ libraryPhotoId: id, caption: 'Lane again' });
    const linked = repo.getSnapshot().gratitude.filter((entry) => entry.photos.some((photo) => photo.libraryPhotoId === id));
    expect(linked).toHaveLength(1);
    expect(linked[0]?.photos[0]?.storagePath).toBe(`${userId}/${id}.jpg`);

    await repo.setBuddyPhotoShares(id, [PEOPLE.jordan], true);
    expect((await repo.listSharedPhotos()).find((row) => row.id === id)?.buddyIds).toEqual([PEOPLE.jordan]);
    await repo.setBuddyPhotoShares(id, [], false);
    const cleared = (await repo.listSharedPhotos()).find((row) => row.id === id);
    expect(cleared?.buddyIds).toEqual([]);
    expect(cleared?.allowSave).toBe(false);

    await repo.deleteSharedPhoto(id);
    expect(repo.getSnapshot().gratitude.some((entry) => entry.photos.some((photo) => photo.libraryPhotoId === id))).toBe(false);
  });

  it('describes the migration for private library photos and revocable shares', () => {
    const sql = readFileSync('supabase/migrations/20261204120000_library_photo_shares.sql', 'utf8');
    expect(sql).toContain('Not applied to the live project');
    expect(sql).toContain('library_photo_id uuid references public.buddy_photos (id) on delete cascade');
    expect(sql).toContain('create index if not exists gratitude_photos_library_photo_idx');
    expect(sql).toContain('function public.set_buddy_photo_shares');
    expect(sql).toContain('delete from public.buddy_photo_recipients');
    expect(sql).toContain('if asked > 0 and cardinality(kept) = 0 then');
    expect(sql).not.toMatch(/if recipients is null or cardinality\(recipients\) = 0 then\s*raise exception 'Choose a buddy\.'/);
    expect(sql).toContain('create policy buddy_photos_select on public.buddy_photos');
    expect(sql).toContain('for select to authenticated');
    expect(sql).toContain('using ((select public.buddy_photo_visible(id)))');
    expect(sql).toContain('create policy buddy_photo_recipients_select');
    expect(sql).toContain('grant select (id, owner_id, caption, storage_path, created_at, published_at, allow_save)');
    expect(sql).not.toMatch(/grant (insert|update|delete) on public\.buddy_photos/i);
    expect(sql).toContain('create policy buddy_photos_storage_read on storage.objects');
    expect(sql).toContain('public.can_read_buddy_photo(name)');
    expect(sql).toContain('set public = false');
    expect(sql).toContain('auth.uid() is distinct from new.user_id');

    const signer = readFileSync('supabase/functions/buddy-photo-url/index.ts', 'utf8');
    expect(signer).toContain('const SHARED_SECONDS = 5 * 60');
    expect(signer.indexOf("rpc('buddy_photo_feed')")).toBeLessThan(signer.indexOf('createSignedUrl'));

    const screen = readFileSync('src/ui/SharedPhotos.tsx', 'utf8');
    expect(screen).toContain('label="Share"');
    expect(screen).toContain('label="Unshare"');
    expect(screen).toContain('UNSHARE_KEPT_COPIES');
    expect(screen).toContain('setBuddyPhotoShares');
    expect(screen).toContain("width: '100%'");
    expect(screen).not.toContain('ScrollView');
    expect(screen).toContain('linkLibraryPhotoToGratitude');
  });
});
