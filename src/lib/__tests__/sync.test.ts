import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Note, Folder } from '../db';

type Row = Record<string, unknown>;

function createTableMock<T extends { id: string }>(initial: T[] = []) {
  const store = new Map<string, T>(initial.map((r) => [r.id, structuredClone(r)]));
  return {
    _store: store,
    get: vi.fn(async (id: string) => {
      const v = store.get(id);
      return v ? structuredClone(v) : undefined;
    }),
    add: vi.fn(async (item: T) => {
      store.set(item.id, structuredClone(item));
      return item.id;
    }),
    put: vi.fn(async (item: T) => {
      store.set(item.id, structuredClone(item));
      return item.id;
    }),
    bulkPut: vi.fn(async (items: T[]) => {
      for (const item of items) store.set(item.id, structuredClone(item));
    }),
    bulkDelete: vi.fn(async (ids: string[]) => {
      for (const id of ids) store.delete(id);
    }),
    toArray: vi.fn(async () => Array.from(store.values()).map((r) => structuredClone(r))),
    where: vi.fn((field: string) => ({
      equals: vi.fn((val: unknown) => ({
        toArray: vi.fn(async () =>
          Array.from(store.values())
            .filter((r) => (r as Row)[field] === val)
            .map((r) => structuredClone(r)),
        ),
      })),
    })),
  };
}

let notesTable = createTableMock<Note>();
let foldersTable = createTableMock<Folder>();

const mockState = {
  notesUpsertCalls: [] as unknown[],
  notesDeleteCalls: [] as string[][],
  foldersUpsertCalls: [] as unknown[],
  foldersDeleteCalls: [] as string[][],
  notesUpsertError: null as unknown,
  notesDeleteError: null as unknown,
  notesPullError: null as unknown,
  foldersUpsertError: null as unknown,
  foldersDeleteError: null as unknown,
  serverNotes: [] as Row[] | null,
  serverFolders: [] as Row[] | null,
};

vi.mock('../db', () => ({
  db: {
    get notes() {
      return notesTable;
    },
    get folders() {
      return foldersTable;
    },
    transaction: vi.fn(async (_m: unknown, _t: unknown, cb: () => Promise<void>) => cb()),
  },
}));

vi.mock('../supabase', () => ({
  supabase: {
    from: vi.fn((table: string) => ({
      upsert: vi.fn(async (rows: unknown) => {
        if (table === 'notes') {
          mockState.notesUpsertCalls.push(rows);
          return { error: mockState.notesUpsertError };
        }
        mockState.foldersUpsertCalls.push(rows);
        return { error: mockState.foldersUpsertError };
      }),
      delete: vi.fn(() => {
        let deletedIds: string[] = [];
        const builder = {
          in: vi.fn((_col: string, ids: string[]) => {
            deletedIds = ids;
            return builder;
          }),
          eq: vi.fn(() => builder),
          then: (resolve: (val: { error: unknown }) => void) => {
            if (table === 'notes') {
              mockState.notesDeleteCalls.push(deletedIds);
              return Promise.resolve({ error: mockState.notesDeleteError }).then(resolve);
            }
            mockState.foldersDeleteCalls.push(deletedIds);
            return Promise.resolve({ error: mockState.foldersDeleteError }).then(resolve);
          },
        };
        return builder;
      }),
      select: vi.fn(() => ({
        eq: vi.fn(async (_col: string, userId: string) => {
          if (table === 'notes') {
            if (mockState.notesPullError) return { data: null, error: mockState.notesPullError };
            return {
              data: mockState.serverNotes
                ? mockState.serverNotes.filter((n) => n.user_id === userId)
                : null,
              error: null,
            };
          }
          return {
            data: mockState.serverFolders
              ? mockState.serverFolders.filter((f) => f.user_id === userId)
              : null,
            error: null,
          };
        }),
      })),
    })),
  },
}));

import { syncNotes, syncFolders, adoptGuestDataForUser } from '../sync';

function makeNote(overrides: Partial<Note> & { id: string; user_id: string }): Note {
  return {
    title: 'Title',
    content: 'Content',
    folder: 'All Notes',
    images: [],
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    is_dirty: 0,
    is_deleted: 0,
    ...overrides,
  };
}

function makeFolder(overrides: Partial<Folder> & { id: string; user_id: string }): Folder {
  return {
    name: 'Work',
    created_at: '2026-01-01T00:00:00.000Z',
    is_dirty: 0,
    is_deleted: 0,
    ...overrides,
  };
}

beforeEach(() => {
  notesTable = createTableMock<Note>();
  foldersTable = createTableMock<Folder>();
  mockState.notesUpsertCalls = [];
  mockState.notesDeleteCalls = [];
  mockState.foldersUpsertCalls = [];
  mockState.foldersDeleteCalls = [];
  mockState.notesUpsertError = null;
  mockState.notesDeleteError = null;
  mockState.notesPullError = null;
  mockState.foldersUpsertError = null;
  mockState.foldersDeleteError = null;
  mockState.serverNotes = [];
  mockState.serverFolders = [];
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('syncNotes & syncFolders regression suite', () => {
  it('ignores empty or whitespace userId without calling Supabase', async () => {
    await syncNotes('   ');
    await syncFolders('');
    expect(mockState.notesUpsertCalls).toHaveLength(0);
    expect(mockState.foldersUpsertCalls).toHaveLength(0);
  });

  it('isolates multi-user local rows on push, delete, and server-deletion propagation', async () => {
    notesTable = createTableMock<Note>([
      makeNote({ id: 'a1', user_id: 'user-A', is_dirty: 1 }),
      makeNote({ id: 'a2', user_id: 'user-A', is_dirty: 0 }),
      makeNote({ id: 'b1', user_id: 'user-B', is_dirty: 1 }),
      makeNote({ id: 'b-stale', user_id: 'user-B', is_dirty: 0 }),
    ]);
    mockState.serverNotes = [
      { id: 'b1', user_id: 'user-B', title: 'Title', content: 'Content', folder: 'All Notes', images: [], created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z' },
    ];

    await syncNotes('user-B');

    expect((mockState.notesUpsertCalls.flat() as Row[]).map((r) => r.id)).toEqual(['b1']);
    expect(notesTable._store.get('a1')?.is_dirty).toBe(1);
    expect(notesTable._store.has('a2')).toBe(true);
    expect(notesTable._store.has('b-stale')).toBe(false);
  });

  it('preserves committed upsert on delete failure and surfaces AggregateError on dual push failure', async () => {
    notesTable = createTableMock<Note>([
      makeNote({ id: 'n-up', user_id: 'u1', is_dirty: 1, is_deleted: 0 }),
      makeNote({ id: 'n-del', user_id: 'u1', is_dirty: 1, is_deleted: 1 }),
    ]);
    mockState.notesDeleteError = new Error('delete failed');

    await expect(syncNotes('u1')).rejects.toThrow('delete failed');
    expect(notesTable._store.get('n-up')?.is_dirty).toBe(0);
    expect(notesTable._store.get('n-del')?.is_dirty).toBe(1);

    // Now fail both upsert and delete -> AggregateError
    notesTable = createTableMock<Note>([
      makeNote({ id: 'n-up', user_id: 'u1', is_dirty: 1, is_deleted: 0 }),
      makeNote({ id: 'n-del', user_id: 'u1', is_dirty: 1, is_deleted: 1 }),
    ]);
    mockState.notesUpsertError = new Error('upsert failed');
    mockState.notesDeleteError = new Error('delete failed');

    await expect(syncNotes('u1')).rejects.toBeInstanceOf(AggregateError);
  });

  it('preserves committed push state if pull fails afterward', async () => {
    notesTable = createTableMock<Note>([
      makeNote({ id: 'n1', user_id: 'u1', is_dirty: 1, is_deleted: 0 }),
    ]);
    mockState.notesPullError = new Error('pull timeout');

    await expect(syncNotes('u1')).rejects.toThrow('pull timeout');
    expect(notesTable._store.get('n1')?.is_dirty).toBe(0);
  });

  it('falls back to created_at when localNote.updated_at is empty and respects timestamps', async () => {
    notesTable = createTableMock<Note>([
      makeNote({ id: 'n1', user_id: 'u1', title: 'Local', created_at: '2026-01-05T00:00:00.000Z', updated_at: '', is_dirty: 0 }),
    ]);
    mockState.serverNotes = [
      { id: 'n1', user_id: 'u1', title: 'Older Server', content: 'x', folder: 'All Notes', images: [], created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-02T00:00:00.000Z' },
    ];

    await syncNotes('u1');
    expect(notesTable._store.get('n1')?.title).toBe('Local');
  });

  it('skips null, undefined, and blank IDs instead of coercing them to "null"/"undefined"', async () => {
    foldersTable = createTableMock<Folder>([
      makeFolder({ id: '101', user_id: 'u1', name: 'Old', is_dirty: 0 }),
      makeFolder({ id: '102', user_id: 'u1', name: 'Deleted', is_dirty: 0 }),
    ]);
    mockState.serverFolders = [
      { id: 101, user_id: 'u1', name: 'Renamed', created_at: '2026-01-01T00:00:00.000Z' },
      { id: null, user_id: 'u1', name: 'Bad Null', created_at: '2026-01-01T00:00:00.000Z' },
      { id: undefined, user_id: 'u1', name: 'Bad Undef', created_at: '2026-01-01T00:00:00.000Z' },
      { id: '   ', user_id: 'u1', name: 'Bad Blank', created_at: '2026-01-01T00:00:00.000Z' },
    ];

    await syncFolders('u1');

    expect(foldersTable._store.get('101')?.name).toBe('Renamed');
    expect(foldersTable._store.has('102')).toBe(false);
    expect(foldersTable._store.has('null')).toBe(false);
    expect(foldersTable._store.has('undefined')).toBe(false);
    expect(foldersTable._store.size).toBe(1);
  });

  it('adopts guest rows for the signed-in user and drops other accounts rows', async () => {
    notesTable = createTableMock<Note>([
      makeNote({ id: 'g1', user_id: 'guest', is_dirty: 0 }),
      makeNote({ id: 'mine', user_id: 'u1', is_dirty: 0 }),
      makeNote({ id: 'other', user_id: 'u2', is_dirty: 0 }),
    ]);
    foldersTable = createTableMock<Folder>([
      makeFolder({ id: 'f-guest', user_id: 'guest', is_dirty: 0 }),
      makeFolder({ id: 'f-other', user_id: 'u2', is_dirty: 0 }),
    ]);

    await adoptGuestDataForUser('u1');

    expect(notesTable._store.get('g1')).toMatchObject({ user_id: 'u1', is_dirty: 1 });
    expect(notesTable._store.get('mine')?.is_dirty).toBe(0);
    expect(notesTable._store.has('other')).toBe(false);
    expect(foldersTable._store.get('f-guest')).toMatchObject({ user_id: 'u1', is_dirty: 1 });
    expect(foldersTable._store.has('f-other')).toBe(false);
  });

  it('does not wipe local records when server returns null data', async () => {
    notesTable = createTableMock<Note>([makeNote({ id: 'n1', user_id: 'u1', is_dirty: 0 })]);
    mockState.serverNotes = null;
    await syncNotes('u1');
    expect(notesTable._store.has('n1')).toBe(true);
  });
});
