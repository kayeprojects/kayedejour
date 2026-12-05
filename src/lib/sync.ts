import { supabase } from './supabase';
import { db, type Note, type Folder } from './db';

type SyncRecord = {
  id: string;
  user_id: string;
  is_dirty: number;
  is_deleted: number;
};

interface SyncTable<T extends SyncRecord> {
  where(index: string): {
    equals(value: string | number): { toArray(): Promise<T[]> };
  };
  get(id: string): Promise<T | undefined>;
  add(item: T): Promise<string>;
  put(item: T): Promise<string>;
  bulkPut(items: T[]): Promise<unknown>;
  bulkDelete(ids: string[]): Promise<void>;
}

interface ServerNoteRow {
  id: unknown;
  title?: string | null;
  content?: string | null;
  folder?: string | null;
  user_id?: string | null;
  images?: Note['images'] | null;
  created_at?: string | null;
  updated_at?: string | null;
}

interface ServerFolderRow {
  id: unknown;
  name?: string | null;
  user_id?: string | null;
  created_at?: string | null;
}

function normalizeId(raw: unknown): string | null {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? String(raw) : null;
  }
  if (typeof raw === 'bigint') {
    return String(raw);
  }
  return null;
}

function formatError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

function isServerNewer(serverTs?: string | null, localTs?: string | null): boolean {
  const serverTime = serverTs ? Date.parse(serverTs) : Number.NaN;
  const localTime = localTs ? Date.parse(localTs) : Number.NaN;
  if (Number.isNaN(serverTime)) return false;
  if (Number.isNaN(localTime)) return true;
  return serverTime > localTime;
}

async function pushDirtyRecords<T extends SyncRecord>(
  tableName: 'notes' | 'folders',
  table: SyncTable<T>,
  userId: string,
  mapUpsert: (row: T) => Record<string, unknown>,
): Promise<void> {
  const dirtyRows = (await table.where('is_dirty').equals(1).toArray()).filter(
    (row) => row.user_id === userId,
  );
  if (dirtyRows.length === 0) return;

  const toUpsert = dirtyRows.filter((row) => row.is_deleted === 0);
  const toDelete = dirtyRows.filter((row) => row.is_deleted === 1);
  const errors: unknown[] = [];

  if (toUpsert.length > 0) {
    try {
      const { error } = await supabase.from(tableName).upsert(toUpsert.map(mapUpsert));
      if (error) throw error;
      await table.bulkPut(toUpsert.map((row) => ({ ...row, is_dirty: 0 })));
    } catch (err) {
      errors.push(err);
    }
  }

  if (toDelete.length > 0) {
    try {
      const deleteIds = toDelete.map((row) => row.id);
      const { error } = await supabase
        .from(tableName)
        .delete()
        .in('id', deleteIds)
        .eq('user_id', userId);
      if (error) throw error;
      await table.bulkDelete(deleteIds);
    } catch (err) {
      errors.push(err);
    }
  }

  if (errors.length === 1) throw errors[0];
  if (errors.length > 1) {
    throw new AggregateError(errors, `Push failed for ${tableName}`);
  }
}

async function deleteStaleLocalRecords<T extends SyncRecord>(
  table: SyncTable<T>,
  userId: string,
  serverIds: Set<string>,
): Promise<void> {
  const localRows = await table.where('user_id').equals(userId).toArray();
  const staleIds = localRows
    .filter((row) => row.user_id === userId && row.is_dirty === 0 && !serverIds.has(row.id))
    .map((row) => row.id);
  if (staleIds.length > 0) {
    await table.bulkDelete(staleIds);
  }
}

/**
 * On sign-in: notes/folders written as a guest become the user's (and get pushed on
 * the next sync), and rows owned by any other account are dropped from this device.
 */
export async function adoptGuestDataForUser(userId: string): Promise<void> {
  const validUserId = userId?.trim();
  if (!validUserId) return;

  await db.transaction('rw', [db.notes, db.folders], async () => {
    for (const table of [db.notes, db.folders] as unknown as SyncTable<SyncRecord>[]) {
      const guestRows = await table.where('user_id').equals('guest').toArray();
      if (guestRows.length > 0) {
        await table.bulkPut(guestRows.map((row) => ({ ...row, user_id: validUserId, is_dirty: 1 })));
      }
    }

    for (const table of [db.notes, db.folders] as unknown as (SyncTable<SyncRecord> & {
      toArray(): Promise<SyncRecord[]>;
    })[]) {
      const all = await table.toArray();
      const foreignIds = all.filter((r) => r.user_id !== validUserId).map((r) => r.id);
      if (foreignIds.length > 0) await table.bulkDelete(foreignIds);
    }
  });
}

export async function syncNotes(userId: string) {
  const validUserId = userId?.trim();
  if (!validUserId) return;

  try {
    await pushDirtyRecords('notes', db.notes as unknown as SyncTable<Note>, validUserId, (n) => ({
      id: n.id,
      title: n.title,
      content: n.content,
      folder: n.folder,
      user_id: n.user_id,
      images: n.images,
      created_at: n.created_at,
      updated_at: n.updated_at,
    }));

    const { data: serverNotes, error } = await supabase
      .from('notes')
      .select('*')
      .eq('user_id', validUserId);

    if (error) throw error;
    if (!Array.isArray(serverNotes)) return;

    await db.transaction('rw', db.notes, async () => {
      const serverIds = new Set<string>();

      for (const sNote of serverNotes as ServerNoteRow[]) {
        if (sNote.user_id !== validUserId) continue;
        const id = normalizeId(sNote.id);
        if (!id) continue;
        serverIds.add(id);

        const localNote = await db.notes.get(id);
        if (localNote && localNote.user_id !== validUserId) continue;

        const createdAt = sNote.created_at || new Date().toISOString();
        const updatedAt = sNote.updated_at || createdAt;

        if (!localNote) {
          await db.notes.add({
            id,
            title: sNote.title || '',
            content: sNote.content || '',
            folder: sNote.folder || 'Unsorted',
            user_id: validUserId,
            images: Array.isArray(sNote.images) ? sNote.images : [],
            created_at: createdAt,
            updated_at: updatedAt,
            is_dirty: 0,
            is_deleted: 0,
          });
        } else if (localNote.is_dirty === 0) {
          const localTs = localNote.updated_at || localNote.created_at;
          if (isServerNewer(updatedAt, localTs)) {
            await db.notes.put({
              ...localNote,
              title: sNote.title || '',
              content: sNote.content || '',
              folder: sNote.folder || 'Unsorted',
              images: Array.isArray(sNote.images) ? sNote.images : [],
              updated_at: updatedAt,
              is_dirty: 0,
            });
          }
        }
      }

      await deleteStaleLocalRecords(db.notes as unknown as SyncTable<Note>, validUserId, serverIds);
    });
  } catch (error) {
    console.error('Sync failed details:', formatError(error));
    throw error;
  }
}

export async function syncFolders(userId: string) {
  const validUserId = userId?.trim();
  if (!validUserId) return;

  try {
    await pushDirtyRecords('folders', db.folders as unknown as SyncTable<Folder>, validUserId, (f) => ({
      id: f.id,
      name: f.name,
      user_id: f.user_id,
      created_at: f.created_at,
    }));

    const { data: serverFolders, error } = await supabase
      .from('folders')
      .select('*')
      .eq('user_id', validUserId);

    if (error) throw error;
    if (!Array.isArray(serverFolders)) return;

    await db.transaction('rw', db.folders, async () => {
      const serverIds = new Set<string>();

      for (const sFolder of serverFolders as ServerFolderRow[]) {
        if (sFolder.user_id !== validUserId) continue;
        const id = normalizeId(sFolder.id);
        if (!id) continue;
        serverIds.add(id);

        const localFolder = await db.folders.get(id);
        if (localFolder && localFolder.user_id !== validUserId) continue;

        const name = sFolder.name ?? '';
        if (!localFolder) {
          await db.folders.add({
            id,
            name,
            user_id: validUserId,
            created_at: sFolder.created_at || new Date().toISOString(),
            is_dirty: 0,
            is_deleted: 0,
          });
        } else if (localFolder.is_dirty === 0 && localFolder.name !== name) {
          await db.folders.put({
            ...localFolder,
            name,
            is_dirty: 0,
          });
        }
      }

      await deleteStaleLocalRecords(
        db.folders as unknown as SyncTable<Folder>,
        validUserId,
        serverIds,
      );
    });
  } catch (error) {
    console.error('Sync folders failed details:', formatError(error));
    throw error;
  }
}
