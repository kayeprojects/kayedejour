import { useState, useEffect, useCallback, lazy, Suspense } from "react";
import { supabase } from "./lib/supabase";
import { Sidebar } from "./components/Sidebar";
import { NoteGrid } from "./components/NoteGrid";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { ConfirmDialog, type ConfirmRequest } from "./components/ConfirmDialog";
import { ToastViewport } from "./components/Toast";
import type { Session } from "@supabase/supabase-js";
import { Moon, Sun, RefreshCw, Search, Check, Menu, X } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { db } from "./lib/db";
import { useLiveQuery } from "dexie-react-hooks";
import { v4 as uuidv4 } from "uuid";
import { syncNotes, syncFolders, adoptGuestDataForUser } from "./lib/sync";
import { cn } from "./lib/utils";
import { parseLocalDate, toLocalDateKey } from "./lib/date";
import { useToasts } from "./lib/useToasts";
import type { Note } from "./lib/types";

const Editor = lazy(() => import("./components/Editor").then(module => ({ default: module.Editor })));

function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [activeFolder, setActiveFolder] = useState("All Notes");
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<Note | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [lastSyncTime, setLastSyncTime] = useState<Date | null>(null);
  const [pendingChangesCount, setPendingChangesCount] = useState(0);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isMobileSearchOpen, setIsMobileSearchOpen] = useState(false);
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null);
  const { toasts, notify, dismiss } = useToasts();
  const [isDarkMode, setIsDarkMode] = useState(() => {
    const saved = localStorage.getItem('darkMode');
    return saved !== null ? saved === 'true' : true;
  });

  const userId = session?.user?.id;
  const activeUserId = userId || "guest";

  // Only this owner's rows are ever shown (guest rows when signed out).
  const notes = useLiveQuery(async () => {
    const rows = await db.notes.where("user_id").equals(activeUserId).toArray();
    return rows
      .filter((n) => n.is_deleted === 0)
      .sort((a, b) => (b.updated_at || b.created_at).localeCompare(a.updated_at || a.created_at))
      .map((n): Note => ({
        id: n.id,
        title: n.title,
        content: n.content,
        date: n.created_at,
        folder: n.folder,
        user_id: n.user_id,
        images: n.images,
      }));
  }, [activeUserId]) || [];

  const folders = useLiveQuery(async () => {
    const rows = await db.folders.where("user_id").equals(activeUserId).toArray();
    return rows.filter((f) => f.is_deleted === 0);
  }, [activeUserId]) || [];

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }: { data: { session: Session | null } }) => {
      setSession(session);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event: string, session: Session | null) => {
      setSession(session);
    });

    return () => subscription.unsubscribe();
  }, []);

  // On sign-in: adopt guest notes, drop other accounts' rows, then pull/push.
  useEffect(() => {
    if (!userId) {
      setIsLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      setIsLoading(true);
      try {
        await adoptGuestDataForUser(userId);
        await Promise.all([syncNotes(userId), syncFolders(userId)]);
        if (!cancelled) setLastSyncTime(new Date());
      } catch (error) {
        console.error("Initial sync failed:", error);
        if (!cancelled) notify("Couldn't sync with the cloud. Your notes are safe on this device.", "error");
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, notify]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDarkMode);
    localStorage.setItem('darkMode', String(isDarkMode));
  }, [isDarkMode]);

  useEffect(() => {
    const countDirty = async () => {
      const count = await db.notes.where('is_dirty').equals(1).filter((n) => n.user_id === activeUserId).count();
      setPendingChangesCount(count);
    };
    countDirty();
    const interval = setInterval(countDirty, 5000);
    return () => clearInterval(interval);
  }, [activeUserId]);

  const handleSync = useCallback(async () => {
    if (!userId) {
      notify("Sign in with Google to sync your notes across devices.", "info");
      return;
    }
    setIsSyncing(true);
    try {
      await Promise.all([syncNotes(userId), syncFolders(userId)]);
      setLastSyncTime(new Date());
      setPendingChangesCount(0);
      notify("Synced.", "success");
    } catch (error) {
      console.error("Sync error:", error);
      notify("Sync failed. Check your connection and try again.", "error");
    } finally {
      setIsSyncing(false);
    }
  }, [userId, notify]);

  const handleNewNote = useCallback(() => {
    setEditingNote(null);
    setIsEditorOpen(true);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSync();
      } else if (mod && !e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        handleNewNote();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleSync, handleNewNote]);

  const handleLogin = async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin },
    });
    if (error) {
      console.error("Sign in error:", error);
      notify(`Could not start sign in: ${error.message}`, "error");
    }
  };

  const handleLogout = async () => {
    await db.notes.clear();
    await db.folders.clear();
    await supabase.auth.signOut();
    window.location.reload();
  };

  const handleEditNote = (note: Note) => {
    setEditingNote(note);
    setIsEditorOpen(true);
  };

  const handleSaveNote = async (noteData: Note) => {
    try {
      const now = new Date().toISOString();
      const existing = noteData.id ? await db.notes.get(noteData.id) : undefined;

      // Keep the stored timestamp when the user did not change the day.
      const keepDate = existing && noteData.date === toLocalDateKey(existing.created_at);
      const createdAt = keepDate
        ? existing.created_at
        : noteData.date ? parseLocalDate(noteData.date).toISOString() : now;

      const folder = existing
        ? noteData.folder || "Unsorted"
        : activeFolder === "All Notes" ? "Unsorted" : activeFolder;

      const noteToSave = {
        title: noteData.title,
        content: noteData.content,
        folder,
        user_id: activeUserId,
        images: noteData.images || [],
        updated_at: now,
        is_dirty: 1,
        is_deleted: 0,
      };

      if (existing) {
        await db.notes.update(existing.id, { ...noteToSave, created_at: createdAt });
      } else {
        await db.notes.add({ ...noteToSave, id: uuidv4(), created_at: createdAt });
      }

      setIsEditorOpen(false);
      notify("Entry saved.", "success");
    } catch (error) {
      console.error("Error saving note:", error);
      notify("Couldn't save this entry. Try again.", "error");
    }
  };

  const handleDeleteNote = (id: string) => {
    setConfirmRequest({
      title: "Delete this entry?",
      message: "It will be removed from this device and from the cloud on your next sync.",
      confirmLabel: "Delete entry",
      onConfirm: async () => {
        try {
          await db.notes.update(id, { is_deleted: 1, is_dirty: 1 });
          setIsEditorOpen(false);
          notify("Entry deleted.", "success");
        } catch (error) {
          console.error("Error deleting note:", error);
          notify("Couldn't delete this entry.", "error");
        }
      },
    });
  };

  const handleCreateFolder = async (name: string) => {
    try {
      await db.folders.add({
        id: uuidv4(),
        name,
        user_id: activeUserId,
        created_at: new Date().toISOString(),
        is_dirty: 1,
        is_deleted: 0,
      });
    } catch (error) {
      console.error("Error creating folder:", error);
      notify("Couldn't create the collection.", "error");
    }
  };

  const handleDeleteFolder = (id: string) => {
    const folder = folders.find((f) => f.id === id);
    if (!folder) return;
    setConfirmRequest({
      title: `Delete "${folder.name}"?`,
      message: "Entries in this collection are kept and moved to Unsorted.",
      confirmLabel: "Delete collection",
      onConfirm: async () => {
        try {
          const now = new Date().toISOString();
          await db.transaction("rw", db.notes, db.folders, async () => {
            const affected = await db.notes
              .where("user_id").equals(activeUserId)
              .filter((n) => n.folder === folder.name && n.is_deleted === 0)
              .toArray();
            await db.notes.bulkPut(affected.map((n) => ({ ...n, folder: "Unsorted", updated_at: now, is_dirty: 1 })));
            await db.folders.update(id, { is_deleted: 1, is_dirty: 1 });
          });
          if (activeFolder === folder.name) setActiveFolder("All Notes");
        } catch (error) {
          console.error("Error deleting folder:", error);
          notify("Couldn't delete the collection.", "error");
        }
      },
    });
  };

  const query = searchQuery.trim().toLowerCase();
  const filteredNotes = notes.filter((n) => {
    const matchesFolder = activeFolder === "All Notes" || n.folder === activeFolder;
    const matchesSearch = query === "" ||
      n.title.toLowerCase().includes(query) ||
      n.content.toLowerCase().includes(query);
    return matchesFolder && matchesSearch;
  });

  const iconButton =
    "p-2.5 rounded-xl text-ink-soft transition-colors hover:bg-line/60 hover:text-ink active:scale-95 focus-visible:outline-2 focus-visible:outline-accent";

  return (
    <div className="flex min-h-screen w-full bg-paper text-ink transition-colors duration-300">
      <Sidebar
        activeFolder={activeFolder}
        setActiveFolder={setActiveFolder}
        folders={folders}
        onCreateFolder={handleCreateFolder}
        onDeleteFolder={handleDeleteFolder}
        user={session?.user || null}
        onLogin={handleLogin}
        onLogout={handleLogout}
        isMobileOpen={isSidebarOpen}
        onMobileClose={() => setIsSidebarOpen(false)}
      />

      <main className="flex-1 min-w-0 flex flex-col relative">
        <header className="border-b border-line bg-paper/90 backdrop-blur-md z-10 sticky top-0">
          <div className="h-16 flex items-center px-3 sm:px-4 lg:px-8 gap-2 sm:gap-3">
            <button
              onClick={() => setIsSidebarOpen(true)}
              className={cn(iconButton, "lg:hidden")}
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <motion.h2
              key={activeFolder}
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
              className="text-xl sm:text-2xl font-serif font-medium tracking-tight truncate flex-1 min-w-0"
            >
              {activeFolder}
            </motion.h2>

            <div className="flex-1 max-w-md mx-4 hidden lg:block">
              <div className="relative">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-soft" aria-hidden="true" />
                <input
                  id="search-entries"
                  name="search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search entries"
                  aria-label="Search entries"
                  className="w-full pl-10 pr-4 py-2.5 text-sm bg-sidebar border border-line rounded-full focus:outline-none focus:border-accent text-ink placeholder:text-ink-soft"
                />
              </div>
            </div>

            <button
              onClick={() => setIsMobileSearchOpen(!isMobileSearchOpen)}
              className={cn(iconButton, "lg:hidden", isMobileSearchOpen && "bg-ink text-paper hover:bg-ink hover:text-paper")}
              aria-label="Search"
              aria-expanded={isMobileSearchOpen}
            >
              <Search className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-1 sm:gap-2">
              <div className="hidden lg:flex items-center gap-2 text-xs text-ink-soft tabular-nums">
                {pendingChangesCount > 0 && (
                  <span className="border border-line px-2 py-0.5 rounded-full">
                    {pendingChangesCount} unsynced
                  </span>
                )}
                {lastSyncTime && (
                  <span className="flex items-center gap-1">
                    <Check className="w-3 h-3 text-accent" aria-hidden="true" />
                    {lastSyncTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                )}
              </div>

              <button
                onClick={handleSync}
                disabled={isSyncing}
                className={cn(iconButton, isSyncing && 'animate-spin')}
                title="Sync now (Ctrl+Shift+S)"
                aria-label="Sync now"
              >
                <RefreshCw className="w-5 h-5" />
              </button>
              <button
                onClick={() => setIsDarkMode(!isDarkMode)}
                className={iconButton}
                aria-label={isDarkMode ? "Switch to light mode" : "Switch to dark mode"}
              >
                {isDarkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
              </button>
              <div className="text-sm text-ink-soft hidden sm:block px-2 tabular-nums">
                {filteredNotes.length} {filteredNotes.length === 1 ? "entry" : "entries"}
              </div>
            </div>
          </div>

          <AnimatePresence>
            {isMobileSearchOpen && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="overflow-hidden lg:hidden"
              >
                <div className="px-3 pb-3">
                  <div className="relative">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-soft" aria-hidden="true" />
                    <input
                      id="mobile-search-entries"
                      name="mobileSearch"
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search entries"
                      aria-label="Search entries"
                      autoFocus
                      className="w-full pl-10 pr-10 py-3 text-base bg-sidebar border border-line rounded-full focus:outline-none focus:border-accent text-ink placeholder:text-ink-soft"
                    />
                    {searchQuery && (
                      <button
                        onClick={() => setSearchQuery('')}
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full hover:bg-line"
                        aria-label="Clear search"
                      >
                        <X className="w-4 h-4 text-ink-soft" />
                      </button>
                    )}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </header>

        <div className="flex-1 p-3 sm:p-4 lg:p-8" id="scroll-container">
          {isLoading ? (
            <div className="flex items-center justify-center h-64 text-ink-soft" role="status">
              Opening your journal…
            </div>
          ) : (
            <NoteGrid
              notes={filteredNotes}
              onNoteClick={handleEditNote}
              onNewNote={handleNewNote}
              searchQuery={searchQuery}
              onClearSearch={() => setSearchQuery("")}
              showFolderBadge={activeFolder === "All Notes"}
            />
          )}
        </div>
      </main>

      <AnimatePresence>
        {isEditorOpen && (
          <ErrorBoundary onReset={() => setIsEditorOpen(false)}>
            <Suspense fallback={<div className="fixed inset-0 z-50 flex items-center justify-center bg-paper/70 backdrop-blur-sm" role="status">Opening editor…</div>}>
              <Editor
                isOpen={isEditorOpen}
                note={editingNote}
                onClose={() => setIsEditorOpen(false)}
                onSave={handleSaveNote}
                onDelete={handleDeleteNote}
                folders={folders}
                activeFolder={activeFolder}
                notify={notify}
              />
            </Suspense>
          </ErrorBoundary>
        )}
      </AnimatePresence>

      <ConfirmDialog request={confirmRequest} onClose={() => setConfirmRequest(null)} />
      <ToastViewport toasts={toasts} onDismiss={dismiss} />
    </div>
  );
}

export default App;
