import { useState } from 'react'
import { usePlayer } from '../store/usePlayerStore'
import { fmtTime, truncate } from '../utils/format'
import { I } from './icons'

export const ROW_H = 68

/**
 * Fixed-height result row — a hard requirement of the virtualizer.
 * No layout animations inside; only opacity/transform.
 */
export function TrackCard({ track, index, list }) {
  const { current, status, playTrack } = usePlayer()
  const [badImg, setBadImg] = useState(false)
  const active = current?.id === track.id
  const playing = active && status === 'playing'
  const loading = active && status === 'loading'

  return (
    <button
      onClick={() => playTrack(track, list, index)}
      className={`group flex h-[64px] w-full items-center gap-3 rounded-xl border px-2.5 text-left transition-colors duration-200 ${
        active
          ? 'border-acc bg-white/[0.07] shadow-acc'
          : 'border-white/5 bg-white/[0.02] hover:border-white/20 hover:bg-white/[0.06]'
      }`}
    >
      <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-midnight">
        {track.thumb && !badImg ? (
          <img
            src={track.thumb}
            alt=""
            loading="lazy"
            draggable={false}
            onError={() => setBadImg(true)}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110"
          />
        ) : (
          <div className="grid h-full w-full place-items-center text-white/30">
            <I.Note className="h-5 w-5" />
          </div>
        )}
        <div
          className={`absolute inset-0 grid place-items-center bg-black/45 transition-opacity duration-150 ${
            active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
          }`}
        >
          {loading ? (
            <I.Spinner className="h-4 w-4 animate-spin text-acc" />
          ) : playing ? (
            <div className="eqbars scale-50"><span /><span /><span /><span /><span /></div>
          ) : (
            <I.Play className="h-4.5 w-4.5 h-5 w-5 text-white" />
          )}
        </div>
      </div>

      <div className="min-w-0 flex-1">
        <div className={`truncate text-[13px] font-medium leading-tight ${active ? 'text-acc' : 'text-white/90'}`}>
          {truncate(track.title, 46)}
        </div>
        <div className="truncate text-[11px] text-white/40">{track.artist}</div>
      </div>

      {track.local ? (
        <span className="shrink-0 rounded-md border border-acc/40 px-1.5 py-0.5 text-[9px] font-semibold tracking-wider text-acc">
          LOCAL
        </span>
      ) : track.source === 'audius' ? (
        <span className="shrink-0 rounded-md border border-emerald-300/30 bg-emerald-300/5 px-1.5 py-0.5 text-[10px] tabular-nums text-emerald-300">
          ✦ {fmtTime(track.duration)}
        </span>
      ) : (
        <span className="shrink-0 rounded-md bg-black/40 px-1.5 py-0.5 text-[10px] tabular-nums text-white/45">
          {fmtTime(track.duration)}
        </span>
      )}
    </button>
  )
}
