import { motion, AnimatePresence } from 'framer-motion'
import { usePlayer } from '../store/usePlayerStore'
import { TrackCard, ROW_H } from './TrackCard'
import { VirtualList } from './VirtualList'
import { I } from './icons'

const VIRTUAL_OVERSHOOT = 4

/** Sidebar body: Results (infinite, virtualized) / Up Next tabs. */
export function ResultsPanel() {
  const {
    items, queue, current, tab, setTab,
    searching, loadingMore, hasMore, loadMore, playAt,
    auItems, srcTab, setSrcTab,
  } = usePlayer()
  const shown = srcTab === 'au' ? auItems : items

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="mb-2 flex shrink-0 gap-1 rounded-lg border border-white/5 bg-black/30 p-1">
        {[
          ['results', `Results${items.length ? ` · ${items.length}${hasMore ? '+' : ''}` : ''}`],
          ['queue', `Up Next${queue.length ? ` · ${queue.length}` : ''}`],
        ].map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`relative flex-1 rounded-md px-1 py-1.5 text-[11px] font-medium tracking-wide transition-colors ${
              tab === id ? 'text-acc' : 'text-white/40 hover:text-white/70'
            }`}
          >
            {tab === id && (
              <motion.span
                layoutId="tab-pill"
                className="absolute inset-0 rounded-md bg-white/[0.07] ring-acc"
                transition={{ type: 'spring', stiffness: 400, damping: 32 }}
              />
            )}
            <span className="relative">{label}</span>
          </button>
        ))}
      </div>

      {(auItems.length > 0 || searching) && tab === 'results' && (
        <div className="mb-2 flex shrink-0 gap-1">
          {[
            ['yt', `YouTube${items.length ? ` · ${items.length}` : ''}`],
            ['au', `✦ Audius${auItems.length ? ` · ${auItems.length}` : ''}`],
          ].map(([id, label]) => (
            <button
              key={id}
              onClick={() => setSrcTab(id)}
              className={`flex-1 rounded-md border px-1 py-1 text-[10px] font-medium tracking-wide transition-colors ${
                srcTab === id
                  ? id === 'au'
                    ? 'border-emerald-300/40 bg-emerald-300/10 text-emerald-300'
                    : 'border-white/15 bg-white/[0.06] text-white/80'
                  : 'border-white/5 text-white/35 hover:border-white/15 hover:text-white/60'
              }`}
            >
              {label}
              {id === 'au' && <span className="ml-1 text-[8px] uppercase text-emerald-300/50">always-on</span>}
            </button>
          ))}
        </div>
      )}

      <AnimatePresence mode="wait">
        {tab === 'results' ? (
          <motion.div
            key="results"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="flex min-h-0 flex-1 flex-col"
          >
            {shown.length === 0 && !searching && <EmptyState />}
            {shown.length === 0 && searching && <SkeletonRows />}
            {shown.length > 0 && (
              <VirtualList
                items={shown}
                rowHeight={ROW_H}
                overscan={6}
                endThreshold={VIRTUAL_OVERSHOOT}
                onEndReached={srcTab === 'au' ? undefined : loadMore}
                renderRow={(track, i) => <TrackCard track={track} index={i} list={shown} />}
                footer={
                  srcTab === 'au' ? (
                    <div className="grid h-12 place-items-center">
                      <span className="text-[9px] uppercase tracking-[0.2em] text-emerald-300/40">
                        ✦ open catalog — plays during YouTube blocks
                      </span>
                    </div>
                  ) : (
                    <div className="grid h-12 place-items-center">
                      {loadingMore && <I.Spinner className="h-4 w-4 animate-spin text-acc" />}
                      {!hasMore && !loadingMore && (
                        <span className="text-[10px] uppercase tracking-[0.25em] text-white/20">End of results</span>
                      )}
                    </div>
                  )
                }
              />
            )}
          </motion.div>
        ) : (
          <motion.div
            key="queue"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="flex min-h-0 flex-1 flex-col"
          >
            {queue.length === 0 && <EmptyState queue />}
            {queue.length > 0 && (
              <VirtualList
                items={queue}
                rowHeight={ROW_H}
                overscan={6}
                renderRow={(track, i) => (
                  <QueueRow
                    track={track}
                    active={track.id === current?.id}
                    onPlay={() => playAt(i)}
                  />
                )}
              />
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function QueueRow({ track, active, onPlay }) {
  return (
    <button
      onClick={onPlay}
      className={`flex h-[64px] w-full items-center gap-2.5 rounded-xl border px-3 text-left transition-colors ${
        active ? 'border-acc bg-white/[0.06]' : 'border-transparent hover:border-white/10 hover:bg-white/[0.04]'
      }`}
    >
      {active ? (
        <div className="eqbars scale-[0.4] shrink-0"><span /><span /><span /><span /><span /></div>
      ) : (
        <I.Play className="h-3.5 w-3.5 shrink-0 text-white/40" />
      )}
      <span className={`truncate text-[12px] ${active ? 'text-acc' : 'text-white/75'}`}>{track.title}</span>
    </button>
  )
}

function SkeletonRows() {
  return (
    <div className="flex flex-col gap-1.5">
      {Array.from({ length: 7 }).map((_, i) => (
        <div key={i} className="flex h-[64px] items-center gap-3 rounded-xl border border-white/5 px-2.5">
          <div className="h-11 w-11 animate-pulse rounded-lg bg-white/[0.06]" />
          <div className="flex-1 space-y-2">
            <div className="h-2.5 w-3/4 animate-pulse rounded bg-white/[0.07]" style={{ animationDelay: `${i * 90}ms` }} />
            <div className="h-2 w-1/2 animate-pulse rounded bg-white/[0.05]" style={{ animationDelay: `${i * 90 + 45}ms` }} />
          </div>
        </div>
      ))}
    </div>
  )
}

function EmptyState({ queue }) {
  return (
    <div className="mt-10 flex flex-col items-center gap-2 text-center">
      <div className="grid h-12 w-12 place-items-center rounded-2xl border border-white/10 bg-white/[0.03] text-white/30">
        <I.Search className="h-5 w-5" />
      </div>
      <div className="text-sm font-medium text-white/70">{queue ? 'Queue is empty' : 'Nothing here yet'}</div>
      <div className="max-w-[220px] text-[11px] leading-relaxed text-white/35">
        {queue ? 'Play anything to build a session.' : 'Search a track, artist or mood — Playback starts instantly.'}
      </div>
    </div>
  )
}
