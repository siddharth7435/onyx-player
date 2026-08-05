import { motion, AnimatePresence } from 'framer-motion'
import { usePlayer } from '../store/usePlayerStore'
import { I } from './icons'

export function SearchBar() {
  const { query, setQuery, search, searching, recent, clearRecent } = usePlayer()

  return (
    <div className="flex flex-col gap-2.5">
      <form onSubmit={(e) => { e.preventDefault(); search() }} className="relative">
        <I.Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search songs, artists, moods…"
          spellCheck={false}
          enterKeyHint="search"
          className="w-full rounded-xl border border-white/10 bg-white/5 py-3 pl-10 pr-10 text-sm text-white placeholder:text-white/30 outline-none transition-all duration-300 focus:border-acc focus:shadow-acc"
        />
        {searching && <I.Spinner className="absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-acc" />}
      </form>

      <AnimatePresence initial={false}>
        {recent.length > 0 && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="flex items-center justify-between px-0.5 pb-1">
              <span className="text-[9px] font-medium uppercase tracking-[0.25em] text-white/25">Recent searches</span>
              <button
                onClick={clearRecent}
                className="text-[9px] uppercase tracking-[0.2em] text-white/25 transition-colors hover:text-white/60"
              >
                Clear
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {recent.map((r, i) => (
                <motion.button
                  key={r}
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: 0.03 * i, type: 'spring', stiffness: 320, damping: 24 }}
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.92 }}
                  onClick={() => { setQuery(r); search(r) }}
                  className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] text-white/55 transition-colors hover:border-acc hover:text-acc"
                >
                  {r}
                </motion.button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
