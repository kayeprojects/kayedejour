import { useState } from 'react'
import { Folder, Plus, Book, Trash2, LogOut, User as UserIcon, ChevronDown, X } from 'lucide-react'
import type { User } from '@supabase/supabase-js'
import { motion, AnimatePresence } from 'framer-motion'
import { Button } from './ui/button'
import { cn } from '../lib/utils'
import logo from '../assets/logo.png'
import type { Folder as FolderType } from '../lib/types'

interface SidebarProps {
  activeFolder: string
  setActiveFolder: (folder: string) => void
  folders: FolderType[]
  onCreateFolder: (name: string) => void
  onDeleteFolder: (id: string) => void
  user: User | null
  onLogin: () => void
  onLogout: () => void
  /** Mobile: whether sidebar overlay is open */
  isMobileOpen?: boolean
  /** Mobile: callback to close the sidebar overlay */
  onMobileClose?: () => void
}

const itemBase = "w-full flex items-center gap-3 px-3 py-2.5 lg:py-2 rounded-lg text-sm transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-accent"
const itemActive = "bg-white dark:bg-card text-ink shadow-sm border border-line font-medium"
const itemIdle = "text-ink-soft hover:bg-line/50 hover:text-ink"

export function Sidebar({ activeFolder, setActiveFolder, folders, onCreateFolder, onDeleteFolder, user, onLogin, onLogout, isMobileOpen = false, onMobileClose }: SidebarProps) {
  const [isCreatingFolder, setIsCreatingFolder] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')
  const [isProfileOpen, setIsProfileOpen] = useState(false)

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (newFolderName.trim()) {
      onCreateFolder(newFolderName.trim())
      setNewFolderName('')
      setIsCreatingFolder(false)
    }
  }

  const handleFolderSelect = (folder: string) => {
    setActiveFolder(folder)
    onMobileClose?.()
  }

  return (
    <>
      <AnimatePresence>
        {isMobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 z-30 lg:hidden"
            onClick={onMobileClose}
          />
        )}
      </AnimatePresence>

      <aside
        className={cn(
          "bg-sidebar flex flex-col transition-transform duration-300 h-screen shrink-0 z-40 border-r border-line",
          "lg:relative lg:translate-x-0 lg:w-64 lg:sticky lg:top-0",
          "fixed inset-y-0 left-0 w-[280px] sm:w-80",
          isMobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        )}
      >
        <button
          onClick={onMobileClose}
          className="absolute top-4 right-4 p-2 rounded-full bg-line/60 text-ink-soft hover:text-ink lg:hidden z-50"
          aria-label="Close sidebar"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="p-6 lg:p-7">
          <div className="flex items-center gap-3">
            <img src={logo} alt="" className="w-11 h-11 object-contain" width={44} height={44} />
            <h1 className="text-2xl font-serif font-medium tracking-tight text-ink">
              kayedejour'
            </h1>
          </div>
        </div>

        <nav className="flex-1 px-3 lg:px-4 space-y-1 overflow-y-auto" aria-label="Collections">
          <div className="text-xs font-semibold text-ink-soft mb-3 px-3">Collections</div>

          <button
            onClick={() => handleFolderSelect('All Notes')}
            aria-current={activeFolder === 'All Notes' ? 'page' : undefined}
            className={cn(itemBase, activeFolder === 'All Notes' ? itemActive : itemIdle)}
          >
            <Book className="w-4 h-4" aria-hidden="true" />
            All Notes
          </button>

          <AnimatePresence initial={false}>
            {folders.map((folder) => (
              <motion.div
                key={folder.id}
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="group relative flex items-center"
              >
                <button
                  onClick={() => handleFolderSelect(folder.name)}
                  aria-current={activeFolder === folder.name ? 'page' : undefined}
                  className={cn(itemBase, 'pr-10', activeFolder === folder.name ? itemActive : itemIdle)}
                >
                  <Folder className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{folder.name}</span>
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    onDeleteFolder(folder.id)
                  }}
                  className="absolute right-2 p-1.5 text-ink-soft hover:text-red-500 transition-opacity opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-visible:opacity-100"
                  title="Delete collection"
                  aria-label={`Delete collection ${folder.name}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </motion.div>
            ))}
          </AnimatePresence>

          {isCreatingFolder ? (
            <form onSubmit={handleCreateSubmit} className="px-3 py-2">
              <input
                id="new-collection-name"
                name="collectionName"
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="Collection name"
                aria-label="New collection name"
                autoFocus
                onBlur={() => setIsCreatingFolder(false)}
                className="w-full bg-card border border-line rounded-lg px-3 py-1.5 text-sm text-ink focus:outline-none focus:border-accent"
              />
            </form>
          ) : (
            <Button
              variant="ghost"
              onClick={() => setIsCreatingFolder(true)}
              className="w-full justify-start gap-3 px-3 py-2.5 lg:py-2 text-ink-soft hover:text-ink"
            >
              <Plus className="w-4 h-4" />
              New Collection
            </Button>
          )}
        </nav>

        <div className="p-4 border-t border-line relative">
          {user ? (
            <>
              <button
                onClick={() => setIsProfileOpen(!isProfileOpen)}
                aria-expanded={isProfileOpen}
                className="w-full flex items-center gap-3 px-3 py-2.5 lg:py-2 rounded-lg hover:bg-line/50 transition-colors"
              >
                {user.user_metadata.avatar_url ? (
                  <img src={user.user_metadata.avatar_url} alt="" className="w-8 h-8 rounded-full" referrerPolicy="no-referrer" />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-line flex items-center justify-center">
                    <UserIcon className="w-4 h-4 text-ink-soft" />
                  </div>
                )}
                <div className="flex-1 text-left overflow-hidden">
                  <p className="text-sm font-medium text-ink truncate">
                    {user.user_metadata.full_name || user.email}
                  </p>
                  <p className="text-xs text-ink-soft truncate">{user.email}</p>
                </div>
                <ChevronDown className={`w-4 h-4 text-ink-soft transition-transform ${isProfileOpen ? 'rotate-180' : ''}`} />
              </button>

              <AnimatePresence>
                {isProfileOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 8, scale: 0.97 }}
                    transition={{ duration: 0.15 }}
                    style={{ transformOrigin: 'bottom' }}
                    className="absolute bottom-full left-4 right-4 mb-2 bg-card rounded-xl shadow-lg border border-line py-1"
                  >
                    <Button
                      variant="ghost"
                      onClick={onLogout}
                      className="w-full justify-start gap-2 px-4 text-red-600 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-900/20 dark:hover:text-red-400"
                    >
                      <LogOut className="w-4 h-4" />
                      Sign Out
                    </Button>
                  </motion.div>
                )}
              </AnimatePresence>
            </>
          ) : (
            <Button onClick={onLogin} className="w-full justify-start gap-3 px-3">
              <UserIcon className="w-4 h-4" />
              Sign In
            </Button>
          )}
        </div>
      </aside>
    </>
  )
}
