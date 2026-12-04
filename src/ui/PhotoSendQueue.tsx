import AsyncStorage from '@react-native-async-storage/async-storage';
import { usePathname, useRouter } from 'expo-router';
import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { useRepository } from '@/data';
import {
  PHOTO_SEND_QUEUE_KEY,
  createPhotoSendQueue,
  parsePersistedPhotoSends,
  photoSendFailedMessage,
  serializePhotoSends,
  visibleFailedPhotoToast,
  type PhotoSendQueue,
  type QueuedPhotoSend,
} from '@/domain/buddyPhotoSend';
import { randomId } from '@/domain/id';
import {
  GRATITUDE_LINK_MISSED,
  PHOTOS_SETTINGS_HINT,
  queuedShareLines,
  type PhotoSource,
} from '@/domain/sharedPhotos';
import { useAppTheme } from '@/ui/theme';
import { Button, Card, T } from '@/ui/ui';

type EnqueueInput = {
  caption: string;
  bytes: Uint8Array;
  previewUri: string;
  buddyIds: string[];
  buddyNames: string[];
  allowSave: boolean;
  source: PhotoSource;
  gratitude: boolean;
  onProfile: boolean;
  photoId?: string;
};

type LibraryNotice = {
  id: string;
  lines: string[];
  settingsHint: boolean;
};

type PhotoSendQueueApi = {
  items: QueuedPhotoSend[];
  notice: LibraryNotice | null;
  dismissNotice: () => void;
  enqueue: (input: EnqueueInput) => string;
  retry: (id: string) => void;
  remove: (id: string) => void;
};

const PhotoSendContext = createContext<PhotoSendQueueApi | null>(null);

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array | null {
  try {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  } catch {
    return null;
  }
}

async function cacheSendFile(id: string, previewUri: string, bytes: Uint8Array): Promise<string> {
  try {
    const FileSystem = await import('expo-file-system/legacy');
    if (!FileSystem.cacheDirectory) return previewUri;
    const dir = `${FileSystem.cacheDirectory}buddy-photo-sends/`;
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    const path = `${dir}${id}.jpg`;
    if (previewUri && !/^https:\/\//i.test(previewUri)) {
      try {
        await FileSystem.copyAsync({ from: previewUri, to: path });
        return path;
      } catch {
        // Fall through and write the bytes.
      }
    }
    await FileSystem.writeAsStringAsync(path, bytesToBase64(bytes), { encoding: FileSystem.EncodingType.Base64 });
    return path;
  } catch {
    return previewUri;
  }
}

async function readCachedBytes(previewUri: string): Promise<Uint8Array | null> {
  if (!previewUri || /^https:\/\//i.test(previewUri)) return null;
  try {
    const FileSystem = await import('expo-file-system/legacy');
    const value = await FileSystem.readAsStringAsync(previewUri, { encoding: FileSystem.EncodingType.Base64 });
    return base64ToBytes(value);
  } catch {
    return null;
  }
}

async function removeCachedFile(previewUri: string): Promise<void> {
  if (!previewUri || /^https:\/\//i.test(previewUri)) return;
  if (!previewUri.includes('buddy-photo-sends/')) return;
  try {
    const FileSystem = await import('expo-file-system/legacy');
    await FileSystem.deleteAsync(previewUri, { idempotent: true });
  } catch {
    return;
  }
}

export function PhotoSendQueueProvider({ children }: { children: ReactNode }) {
  const repo = useRepository();
  const repoRef = useRef(repo);
  repoRef.current = repo;
  const cancelled = useRef(new Set<string>());
  const noteRef = useRef<(line: string) => void>(() => undefined);
  const queueRef = useRef<PhotoSendQueue | null>(null);
  if (!queueRef.current) {
    queueRef.current = createPhotoSendQueue({
      send: async (item, bytes) => {
        if (cancelled.current.has(item.id)) return;
        await repoRef.current.sendSharedPhoto({
          caption: item.caption,
          bytes,
          previewUri: item.previewUri,
          buddyIds: item.buddyIds.slice(),
          allowSave: item.allowSave,
          photoId: item.id,
        });
        if (cancelled.current.has(item.id)) {
          await repoRef.current.deleteSharedPhoto(item.id).catch(() => undefined);
          return;
        }
        if (item.gratitude) {
          try {
            await repoRef.current.linkLibraryPhotoToGratitude({
              libraryPhotoId: item.id,
              caption: item.caption,
              previewUri: item.previewUri,
            });
          } catch (error) {
            console.error(error);
            noteRef.current(GRATITUDE_LINK_MISSED);
          }
        }
        if (item.onProfile) {
          void repoRef.current.addProfilePhoto({
            bytes,
            role: 'gallery',
            caption: item.caption,
          }).catch((error: unknown) => console.error(error));
        }
      },
      bytesFor: async (item) => readCachedBytes(item.previewUri),
      persist: (rows) => {
        void AsyncStorage.setItem(PHOTO_SEND_QUEUE_KEY, serializePhotoSends(rows));
      },
    });
  }
  const queue = queueRef.current;
  const items = useSyncExternalStore(queue.subscribe, queue.getItems, queue.getItems);
  const [notice, setNotice] = useState<LibraryNotice | null>(null);
  noteRef.current = (line) => {
    setNotice((current) => {
      if (!current) return { id: 'library-note', lines: [line], settingsHint: false };
      if (current.lines.includes(line)) return current;
      return { ...current, lines: [...current.lines, line] };
    });
  };

  useEffect(() => {
    if (!notice) return;
    if (items.some((item) => item.id === notice.id && item.status === 'failed')) setNotice(null);
  }, [items, notice]);

  useEffect(() => {
    let stopped = false;
    void AsyncStorage.getItem(PHOTO_SEND_QUEUE_KEY).then((raw) => {
      if (stopped) return;
      const rows = parsePersistedPhotoSends(raw);
      if (rows.length) queue.hydrate(rows);
    });
    return () => {
      stopped = true;
    };
  }, [queue]);

  const api = useMemo<PhotoSendQueueApi>(() => ({
    items,
    notice,
    dismissNotice: () => setNotice(null),
    enqueue: (input) => {
      const id = input.photoId ?? randomId();
      cancelled.current.delete(id);
      queue.rememberBytes(id, input.bytes);
      const createdAt = new Date().toISOString();
      queue.enqueue({
        id,
        caption: input.caption,
        previewUri: input.previewUri,
        buddyIds: input.buddyIds,
        buddyNames: input.buddyNames,
        allowSave: input.allowSave,
        source: input.source,
        gratitude: input.gratitude,
        onProfile: input.onProfile,
        createdAt,
        bytes: input.bytes,
      });
      setNotice({
        id,
        lines: queuedShareLines({ buddyNames: input.buddyNames, source: input.source }),
        settingsHint: false,
      });
      if (input.source === 'camera') {
        void saveCameraCopy(id, input.previewUri, input.buddyNames, (noticeId, patch) => {
          setNotice((current) => (current && current.id === noticeId ? patch(current) : current));
        });
      }
      void cacheSendFile(id, input.previewUri, input.bytes).then((previewUri) => {
        if (previewUri !== input.previewUri) queue.patchPreview(id, previewUri);
      });
      return id;
    },
    retry: (id) => {
      cancelled.current.delete(id);
      queue.retry(id);
    },
    remove: (id) => {
      cancelled.current.add(id);
      const item = queue.getItems().find((row) => row.id === id);
      queue.remove(id);
      void repoRef.current.deleteSharedPhoto(id).catch(() => undefined);
      if (item) void removeCachedFile(item.previewUri);
    },
  }), [items, notice, queue]);

  return <PhotoSendContext.Provider value={api}>{children}</PhotoSendContext.Provider>;
}

async function saveCameraCopy(
  id: string,
  previewUri: string,
  buddyNames: readonly string[],
  update: (id: string, patch: (current: LibraryNotice) => LibraryNotice) => void,
): Promise<void> {
  const { openPhotoSettings, saveJpegToLibrary } = await import('@/ui/saveSharedPhoto');
  const result = await saveJpegToLibrary(previewUri);
  if (result === 'saved') {
    update(id, (current) => ({
      ...current,
      lines: [
        ...queuedShareLines({ buddyNames, source: 'camera', photosSaved: true }),
        ...current.lines.filter((line) => line === GRATITUDE_LINK_MISSED),
      ],
    }));
    return;
  }
  if (result === 'denied') {
    update(id, (current) => ({ ...current, settingsHint: true }));
    await openPhotoSettings();
  }
}

export function usePhotoSendQueue(): PhotoSendQueueApi {
  const value = useContext(PhotoSendContext);
  if (!value) throw new Error('Photo send queue missing');
  return value;
}

/** Shown on every screen except Shared Photos, where the failed item already has Retry and Remove. */
export function PhotoSendToast() {
  const theme = useAppTheme();
  const pathname = usePathname();
  const router = useRouter();
  const queue = usePhotoSendQueue();
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const onSharedPhotosScreen = pathname === '/shared-photos';
  const toast = visibleFailedPhotoToast(queue.items, { onSharedPhotosScreen, dismissedIds });
  if (!toast) return null;
  const message = photoSendFailedMessage(toast.buddyNames);
  return (
    <View style={{ position: 'absolute', left: 16, right: 16, bottom: 28, zIndex: 28 }}>
      <Card>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={message}
          onPress={() => {
            queue.retry(toast.id);
            if (!onSharedPhotosScreen) router.push('/shared-photos' as never);
          }}
          style={{ minHeight: 44, justifyContent: 'center' }}
        >
          <T style={{ fontFamily: theme.font.bodyStrong }}>{message}</T>
        </Pressable>
        <Button
          label="Retry"
          onPress={() => {
            queue.retry(toast.id);
            if (!onSharedPhotosScreen) router.push('/shared-photos' as never);
          }}
        />
        <Button label="Close" tone="quiet" onPress={() => setDismissedIds((current) => [...current, toast.id])} />
      </Card>
    </View>
  );
}

/** Confirmation for a share that has been queued. A denied Photos save opens Settings and does not block the share. */
export function LibraryShareToast() {
  const theme = useAppTheme();
  const queue = usePhotoSendQueue();
  const notice = queue.notice;
  if (!notice) return null;
  return (
    <View style={{ position: 'absolute', left: 16, right: 16, bottom: 28, zIndex: 27 }}>
      <Card style={{ alignSelf: 'stretch', width: '100%' }}>
        {notice.lines.map((line) => (
          <T key={line} style={{ fontFamily: theme.font.bodyStrong }}>{line}</T>
        ))}
        {notice.settingsHint ? (
          <T>{PHOTOS_SETTINGS_HINT}</T>
        ) : null}
        {notice.settingsHint ? (
          <Button label="Open Settings" onPress={() => void import('@/ui/saveSharedPhoto').then((mod) => mod.openPhotoSettings())} />
        ) : null}
        <Button label="Close" tone="quiet" onPress={queue.dismissNotice} />
      </Card>
    </View>
  );
}
