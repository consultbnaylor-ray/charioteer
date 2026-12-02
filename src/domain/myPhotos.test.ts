import { readdirSync, readFileSync } from 'node:fs';

import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async () => null,
    setItem: async () => undefined,
    removeItem: async () => undefined,
  },
}));

import { DemoRepository } from '@/data/demo-repository';
import { DEMO_PASSWORD } from '@/data/demo-seed';
import { gratitudeSectionBoxes, photoSectionBoxes, sectionShareState } from '@/domain/sectionShare';
import { defaultProfileSharing, projectPublicProfile, type ShareSource } from '@/domain/profileSharing';
import {
  listMyPhotos,
  MY_PHOTOS_LINE,
  MY_PHOTOS_LINK,
  setGratitudePhotoShared,
  setProfilePhotoShared,
  SHARED_ON_PROFILE,
} from '@/domain/myPhotos';

const OWNER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const PROGRESS = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
const GALLERY = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';
const AVATAR = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1';
const LINE = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1';
const GRATITUDE = 'ffffffff-ffff-4fff-8fff-fffffffffff1';

function source(): ShareSource {
  return {
    now: new Date('2026-10-11T12:00:00.000Z'),
    today: '2026-10-11',
    displayName: 'Alex Hart',
    bio: '',
    town: null,
    stage: 'exploring',
    sobrietyStartedAt: null,
    weeklySpendGbp: null,
    weeklyUnits: null,
    interestLabels: [],
    reasons: [],
    checkIns: [],
    health: [],
    gratitude: [{
      id: LINE,
      body: 'Window light',
      entryDate: '2026-10-11',
      photos: [{ id: GRATITUDE, caption: 'The morning she rang.', storagePath: `${OWNER}/${GRATITUDE}.jpg`, previewUrl: 'data:image/jpeg;base64,abc' }],
    }],
    vision: [],
    progressPhotos: [{
      id: PROGRESS,
      note: 'private note',
      caption: 'Sober Holiday. A few months off the booze',
      takenOn: '2026-07-01',
      monthIndex: 1,
      visibility: 'community',
    }],
    profilePhotos: [
      { id: AVATAR, role: 'avatar', caption: 'Morning light.', position: 0 },
      { id: GALLERY, role: 'gallery', caption: 'The path after rain.', position: 0 },
    ],
    pinnedQuoteId: null,
  };
}

const rows = {
  progressPhotos: [{
    id: PROGRESS,
    caption: 'Sober Holiday. A few months off the booze',
    takenOn: '2026-07-01',
    monthIndex: 1,
    visibility: 'community' as const,
    previewUrl: 'data:image/jpeg;base64,abc',
  }],
  profilePhotos: [
    { id: AVATAR, role: 'avatar', caption: 'Morning light.', position: 0, previewUrl: 'data:image/jpeg;base64,abc' },
    { id: GALLERY, role: 'gallery', caption: 'The path after rain.', position: 1, previewUrl: null },
  ],
  gratitude: [{
    id: LINE,
    photos: [{ id: GRATITUDE, caption: 'The morning she rang.', previewUrl: 'data:image/jpeg;base64,abc' }],
  }],
};

describe('my photos', () => {
  it('lists every photo the public profile can show, and the tick matches the section switch', () => {
    const sharing = setGratitudePhotoShared(defaultProfileSharing(), LINE, GRATITUDE, true);
    const photos = listMyPhotos({ ...rows, sharing });
    expect(photos.map((photo) => photo.kind)).toEqual(['progress', 'profile', 'profile', 'gratitude']);
    expect(photos.map((photo) => photo.label)).toEqual([
      'Month 1 · Jul 2026',
      'Profile picture',
      'Gallery photo',
      'Gratitude photo',
    ]);
    expect(photos.every((photo) => photo.shared)).toBe(true);
    expect(photos.filter((photo) => photo.sensitive).map((photo) => photo.kind)).toEqual(['progress']);
    expect(JSON.stringify(photos)).not.toContain('private note');

    const progressBoxes = photoSectionBoxes(rows.progressPhotos);
    expect(photos.filter((photo) => photo.kind === 'progress').map((photo) => photo.shared)).toEqual(progressBoxes.map((box) => box.on));
    const gratitudeBoxes = gratitudeSectionBoxes(
      [{ id: LINE, body: 'Window light', photos: rows.gratitude[0]!.photos }],
      sharing.gratitudeIds,
      sharing.gratitudePhotoIds,
    );
    expect(gratitudeBoxes.find((box) => box.id === GRATITUDE)?.on).toBe(true);
    expect(sectionShareState(progressBoxes)).toBe('on');

    const hidden = listMyPhotos({
      ...rows,
      progressPhotos: [{ ...rows.progressPhotos[0]!, visibility: 'private' }],
      sharing: setProfilePhotoShared(sharing, GALLERY, false),
    });
    expect(hidden.find((photo) => photo.id === PROGRESS)?.shared).toBe(false);
    expect(hidden.find((photo) => photo.id === GALLERY)?.shared).toBe(false);
    expect(hidden.find((photo) => photo.id === AVATAR)?.shared).toBe(true);
    const mixed = photoSectionBoxes([{ ...rows.progressPhotos[0]!, visibility: 'private' }, { ...rows.progressPhotos[0]!, id: AVATAR, visibility: 'community' }]);
    expect(sectionShareState(mixed)).toBe('mixed');
  });

  it('drops an unticked photo from the public profile and keeps the private note off it', () => {
    const sharing = setProfilePhotoShared(
      setGratitudePhotoShared(defaultProfileSharing(), LINE, GRATITUDE, true),
      GALLERY,
      false,
    );
    const view = projectPublicProfile(source(), sharing);
    expect(view.progressPhotos.map((photo) => photo.caption)).toEqual(['Sober Holiday. A few months off the booze']);
    expect(view.profilePhotos.map((photo) => photo.id)).toEqual([AVATAR]);
    expect(view.gratitudePhotos.map((photo) => photo.id)).toEqual([GRATITUDE]);
    expect(JSON.stringify(view)).not.toContain('private note');

    const progressOff = projectPublicProfile(source(), { ...sharing, });
    const withoutProgress = projectPublicProfile({
      ...source(),
      progressPhotos: [{ ...source().progressPhotos[0]!, visibility: 'private' }],
    }, sharing);
    expect(withoutProgress.progressPhotos).toEqual([]);
    expect(withoutProgress.sharedLabels).not.toContain('Progress photos');

    const photoOff = setGratitudePhotoShared(sharing, LINE, GRATITUDE, false);
    const hiddenPhoto = projectPublicProfile(source(), photoOff);
    expect(hiddenPhoto.gratitudePhotos).toEqual([]);
    expect(hiddenPhoto.gratitude.map((entry) => entry.id)).toEqual([LINE]);
    expect(progressOff.profilePhotos.map((photo) => photo.id)).toEqual([AVATAR]);
  });

  it('shares the diary line when a gratitude photo is ticked on, and leaves the line when it is unticked', () => {
    const on = setGratitudePhotoShared(defaultProfileSharing(), LINE, GRATITUDE, true);
    expect(on.gratitudePhotoIds).toEqual([GRATITUDE]);
    expect(on.gratitudeIds).toEqual([LINE]);
    const off = setGratitudePhotoShared(on, LINE, GRATITUDE, false);
    expect(off.gratitudePhotoIds).toEqual([]);
    expect(off.gratitudeIds).toEqual([LINE]);
  });
});

describe('my photos screen', () => {
  it('opens from You and ticks each photo without a blocking save', () => {
    const you = readFileSync('src/app/(main)/profile.tsx', 'utf8');
    const screen = readFileSync('src/app/(main)/my-photos.tsx', 'utf8');
    const grid = readFileSync('src/ui/MyPhotos.tsx', 'utf8');
    const words = readFileSync('src/domain/myPhotos.ts', 'utf8');
    expect(words).toContain(MY_PHOTOS_LINK);
    expect(words).toContain(MY_PHOTOS_LINE);
    expect(words).toContain(SHARED_ON_PROFILE);
    expect(you).toContain('MY_PHOTOS_LINK');
    expect(you).toContain("router.push('/my-photos'");
    expect(you.indexOf("router.push('/public-profile'")).toBeLessThan(you.indexOf("router.push('/my-photos'"));
    expect(screen).toContain('<MyPhotos');
    expect(grid).toContain('MY_PHOTOS_LINE');
    expect(grid).toContain('SHARED_ON_PROFILE');
    expect(grid).toContain('accessibilityRole="checkbox"');
    expect(grid).toContain('sensitiveShareConfirm');
    expect(grid).not.toContain('ActivityIndicator');
    expect(grid).not.toContain('<Card');
  });
});

const PLATFORM = `
  create schema if not exists extensions;
  create schema if not exists auth;
  create schema if not exists storage;
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin;
  create table auth.users (
    id uuid primary key,
    email text,
    raw_user_meta_data jsonb
  );
  create or replace function auth.uid() returns uuid
  language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
  $$;
  create table storage.buckets (
    id text primary key,
    name text not null,
    public boolean,
    file_size_limit bigint,
    allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text,
    name text
  );
  create or replace function storage.foldername(name text)
  returns text[]
  language sql immutable as $$
    select string_to_array(name, '/');
  $$;
`;

describe('profile photo share on the database', () => {
  it('omits an unticked profile photo and a private timeline photo from what other people can read', async () => {
    const files = readdirSync('supabase/migrations').filter((name) => name.endsWith('.sql')).sort();
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
      await db.exec(PLATFORM);
      for (const name of files) {
        await db.exec(readFileSync(`supabase/migrations/${name}`, 'utf8'));
      }
      const viewer = '11111111-1111-4111-8111-111111111111';
      await db.exec(`
        insert into auth.users (id, email, raw_user_meta_data) values
          ('${OWNER}', 'alex@example.com', '{"display_name":"Alex Hart"}'),
          ('${viewer}', 'sam@example.com', '{"display_name":"Sam"}');
        update public.profiles
        set display_name = 'Alex Hart', community_visible = true, age_confirmed_18 = true
        where id = '${OWNER}';
        update public.profiles
        set display_name = 'Sam', community_visible = true, age_confirmed_18 = true
        where id = '${viewer}';
        insert into public.profile_photos (id, user_id, role, caption, position, storage_path)
        values
          ('${AVATAR}', '${OWNER}', 'avatar', 'Morning light.', 0, '${OWNER}/${AVATAR}.jpg'),
          ('${GALLERY}', '${OWNER}', 'gallery', 'The path after rain.', 0, '${OWNER}/${GALLERY}.jpg');
        insert into public.progress_photos (id, user_id, taken_on, month_index, note, caption, storage_path, visibility)
        values ('${PROGRESS}', '${OWNER}', '2026-07-01', 1, 'private note', 'Sober Holiday. A few months off the booze', '${OWNER}/${PROGRESS}.jpg', 'community');
      `);
      await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [viewer]);

      const open = await db.query<{ profile: { profilePhotos: { id: string }[]; progressPhotos: { id: string; caption: string }[] } }>(
        `select public.public_profile($1::uuid) as profile`,
        [OWNER],
      );
      expect(open.rows[0]?.profile.profilePhotos.map((photo) => photo.id).sort()).toEqual([AVATAR, GALLERY].sort());
      expect(open.rows[0]?.profile.progressPhotos).toEqual([
        { id: PROGRESS, caption: 'Sober Holiday. A few months off the booze', takenOn: '2026-07-01', monthIndex: 1 },
      ]);
      expect(JSON.stringify(open.rows[0]?.profile)).not.toContain('private note');

      const signed = await db.query<{ id: string }>(
        `select id from public.shared_profile_photos($1::uuid[])`,
        [[AVATAR, GALLERY]],
      );
      expect(signed.rows.map((row) => row.id).sort()).toEqual([AVATAR, GALLERY].sort());

      await db.exec(`
        insert into public.profile_sharing (user_id, settings)
        values ('${OWNER}', '{"hiddenProfilePhotoIds":["${GALLERY}"]}'::jsonb);
        update public.progress_photos set visibility = 'private' where id = '${PROGRESS}';
      `);

      const closed = await db.query<{ profile: { profilePhotos: { id: string }[]; progressPhotos: { id: string }[] } }>(
        `select public.public_profile($1::uuid) as profile`,
        [OWNER],
      );
      expect(closed.rows[0]?.profile.profilePhotos.map((photo) => photo.id)).toEqual([AVATAR]);
      expect(closed.rows[0]?.profile.progressPhotos).toEqual([]);
      const signedAfter = await db.query<{ id: string }>(
        `select id from public.shared_profile_photos($1::uuid[])`,
        [[AVATAR, GALLERY]],
      );
      expect(signedAfter.rows.map((row) => row.id)).toEqual([AVATAR]);
      const timeline = await db.query<{ id: string }>(
        `select id from public.shared_progress_photos($1::uuid[])`,
        [[PROGRESS]],
      );
      expect(timeline.rows).toEqual([]);
    } finally {
      await db.close();
    }
  }, 60_000);
});

describe('my photos in the demo account', () => {
  it('hides an unticked timeline photo and gallery photo from the public profile at once', async () => {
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
    const me = repo.getSnapshot().profile?.id ?? '';
    const progress = repo.getSnapshot().progressPhotos.find((photo) => photo.visibility === 'community');
    const gallery = repo.getSnapshot().profilePhotos.find((photo) => photo.role === 'gallery');
    expect(progress).toBeTruthy();
    expect(gallery).toBeTruthy();
    const before = await repo.publicProfile(me);
    expect(before?.progressPhotos.some((photo) => photo.id === progress?.id)).toBe(true);
    expect(before?.profilePhotos.some((photo) => photo.id === gallery?.id)).toBe(true);

    await repo.setProgressPhotoVisibility([progress!.id], 'private');
    await repo.setProfileSharing(setProfilePhotoShared(repo.getSnapshot().sharing, gallery!.id, false));
    const after = await repo.publicProfile(me);
    expect(after?.progressPhotos.some((photo) => photo.id === progress?.id)).toBe(false);
    expect(after?.profilePhotos.some((photo) => photo.id === gallery?.id)).toBe(false);
    expect(repo.getSnapshot().progressPhotos.some((photo) => photo.id === progress?.id)).toBe(true);
    expect(repo.getSnapshot().profilePhotos.some((photo) => photo.id === gallery?.id)).toBe(true);
  });
});
