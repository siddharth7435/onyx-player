import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { usePlayer } from '../store/usePlayerStore'
import { engine } from '../audio/engineSingleton'
import { EQ_BANDS, EQ_PRESETS } from '../audio/dsp'
import { I } from './icons'

const STAGES = [
  ['SPATIAL OBJECTS', 're-renders the field — HRTF + room / wide / discrete'],
  ['HI-BAND REGEN', 'rebuilds the 15–21 kHz octave lossy cuts (SBR-class)'],
  ['VIRTUAL SUB', 'bass harmonics small speakers can actually play'],
  ['SPECTRAL EXCITER', '4×-oversampled HF harmonics — hiss-free'],
  ['M/S SOUNDSTAGE', 'width + convolution room pad'],
  ['TUBE WARMTH', 'unity-gain soft-clip — warmth without fake loudness'],
  ['CLEAN OUTPUT', 'glue → −1.5 dB true limiter → transparent ceiling'],
  ['LOUDNESS LEVEL', 'off by default — dynamics preserved'],
]

/** Full panel content (used by desktop drawer AND mobile sheet). */
export function EQPanelContent() {
  const {
    enhanceOn, setEnhance, normalizeOn, setNormalize, normDb,
    restoreOn, setRestore, restAir, setRestAir, restSub, setRestSub, transport,
    spatialMode, setSpatialMode, spatialAmount, setSpatialAmount,
  } = usePlayer()
  const [gains, setGains] = useState(() => (engine.ready ? engine.getBandValues() : new Array(EQ_BANDS.length).fill(0)))
  const [preset, setPreset] = useState(null)
  // Probed on open (post-gesture → AudioContext exists most of the time).
  const [spInfo] = useState(() => { try { engine.ensure(); return engine.getSpatialInfo() } catch { return { maxChannels: 2, discreteAvailable: false } } })

  const setBand = (i, v) => {
    const db = parseFloat(v)
    setGains((g) => g.map((x, j) => (j === i ? db : x)))
    setPreset(null)
    engine.ensure()
    engine.setBand(i, db)
  }

  const applyPreset = (name) => {
    const vals = EQ_PRESETS[name] || EQ_PRESETS.flat
    setGains([...vals])
    setPreset(name)
    engine.ensure()
    vals.forEach((db, i) => engine.setBand(i, db))
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-2xl border border-white/10 bg-black/30 p-4">
        <div className="mb-2 flex items-center justify-between text-[9px] tracking-[0.2em] text-white/30">
          <span>7-BAND PARAMETRIC</span>
          <div className="flex gap-1">
            {[
              ['flat', 'FLAT'], ['clarity', 'CLARITY'], ['bass', 'BASS'], ['vocal', 'VOCAL'],
            ].map(([id, label]) => (
              <button
                key={id}
                onClick={() => applyPreset(id)}
                className={`rounded-md border px-1.5 py-1 text-[8px] tracking-[0.14em] transition-colors ${
                  preset === id ? 'border-acc/70 bg-white/[0.06] text-acc' : 'border-white/10 text-white/35 hover:border-white/30 hover:text-white/70'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <p className="mb-2 text-[8.5px] leading-snug text-white/25">
          CLARITY = the tight, polished streaming-service curve (mud cut, presence lift).
        </p>
        <div className="flex justify-between">
          {EQ_BANDS.map((b, i) => (
            <div key={b.label} className="flex flex-col items-center gap-1.5">
              <span className="h-4 text-[9px] tabular-nums text-white/40">
                {gains[i] > 0 ? `+${gains[i].toFixed(0)}` : gains[i].toFixed(0)}
              </span>
              <input
                type="range"
                className="vslider"
                min={-12}
                max={12}
                step={0.5}
                value={gains[i]}
                onChange={(e) => setBand(i, e.target.value)}
              />
              <span className="text-[9px] tracking-wider text-white/35">{b.label}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <ToggleCard
          title="ENHANCE"
          sub="Exciter · soundstage · warmth"
          on={enhanceOn}
          onToggle={() => setEnhance(!enhanceOn)}
        />
        <ToggleCard
          title="NORMALIZE"
          sub={normalizeOn ? `leveling · ${normDb ? `${normDb > 0 ? '+' : ''}${normDb.toFixed(1)} dB` : 'measuring…'}` : 'loudness leveling off'}
          on={normalizeOn}
          onToggle={() => setNormalize(!normalizeOn)}
        />
      </div>

      {/* SPATIAL — honest object-based upmix */}
      <div className="rounded-2xl border border-acc/25 bg-black/30 p-4">
        <div className="mb-1 flex items-center justify-between">
          <span className="text-[9px] font-semibold tracking-[0.2em] text-acc/90">SPATIAL</span>
          <span className="text-[8.5px] tracking-wider text-white/25">
            DEVICE: {spInfo.maxChannels}.0 {spInfo.discreteAvailable ? '· MULTICHANNEL ✓' : ''}
          </span>
        </div>
        <p className="mb-3 text-[9px] leading-relaxed text-white/35">
          M/S object upmix → true 3D field. <span className="text-white/55">Honest DSP — not licensed Dolby Atmos.</span>
        </p>
        <div className="mb-3 grid grid-cols-2 gap-1.5">
          {[
            ['off', 'OFF', 'plain stereo'],
            ['binaural', 'HEADPHONES', 'HRTF + room — sound LEAVES the skull'],
            ['wide', 'WIDE', 'image spills past the speakers'],
            ['crossfeed', 'NEARFIELD', 'room-like bleed for desk speakers'],
            ...(spInfo.discreteAvailable ? [['discrete', `DISCRETE ${spInfo.maxChannels}.0`, 'objects mapped to real channels']] : []),
          ].map(([id, label, hint]) => (
            <button
              key={id}
              onClick={() => setSpatialMode(id)}
              className={`rounded-xl border px-2.5 py-2 text-left transition-all ${
                spatialMode === id ? 'border-acc/70 bg-white/[0.06] shadow-acc' : 'border-white/10 bg-white/[0.02] hover:border-white/25'
              }`}
            >
              <div className={`text-[9px] font-bold tracking-[0.16em] ${spatialMode === id ? 'text-acc' : 'text-white/70'}`}>{label}</div>
              <div className="mt-0.5 text-[8.5px] leading-snug text-white/30">{hint}</div>
            </button>
          ))}
        </div>
        <RestoreSlider label="DEPTH" hint="how much of the field is re-rendered from objects" value={spatialAmount} disabled={spatialMode === 'off'} onChange={setSpatialAmount} />
        <div className="text-[8.5px] leading-relaxed text-white/25">
          Soundbars & TVs: use WIDE or NEARFIELD — no app can see inside a soundbar's drivers,
          but these virtual cues survive on the bar. Centre/rear/height objects cancel safely on mono.
        </div>
      </div>

      {/* RESTORE engine — honest regeneration, clearly labeled as not true lossless */}
      <div className="rounded-2xl border border-acc/25 bg-black/30 p-4">
        <div className="mb-1 flex items-center justify-between">
          <span className="text-[9px] font-semibold tracking-[0.2em] text-acc/90">RESTORE ENGINE</span>
          <button
            onClick={() => setRestore(!restoreOn)}
            className={`relative h-4 w-7 rounded-full transition-colors ${restoreOn ? 'bg-acc' : 'bg-white/15'}`}
          >
            <motion.span
              layout
              transition={{ type: 'spring', stiffness: 500, damping: 32 }}
              className={`absolute top-0.5 h-3 w-3 rounded-full bg-white ${restoreOn ? 'right-0.5' : 'left-0.5'}`}
            />
          </button>
        </div>
        <p className="mb-3 text-[9px] leading-relaxed text-white/35">
          Psychoacoustic regeneration — synthesizes what lossy compression deletes.
          Honest DSP, <span className="text-white/55">not "AI", not true lossless</span>.
        </p>
        <RestoreSlider
          label="AIR REGEN"
          hint="rebuilds the 15–21 kHz octave"
          value={restAir}
          disabled={!restoreOn}
          onChange={setRestAir}
        />
        <RestoreSlider
          label="SUB BASS"
          hint="harmonics small speakers can play"
          value={restSub}
          disabled={!restoreOn}
          onChange={setRestSub}
        />
        <div className="mt-1 text-[8.5px] tracking-wider text-white/25">
          ACTIVE ON DSP · LOSSLESS TRANSPORTS
          {transport === 'direct' && <span className="text-amber-300/80"> — current stream is DIRECT (no CORS), restore bypassed</span>}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        {STAGES.map(([name, sub], i) => (
          <motion.div
            key={name}
            initial={{ opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.05 * i }}
            className="flex items-center gap-3 rounded-xl border border-white/5 bg-white/[0.03] px-3 py-2.5"
          >
            <span className={`h-1.5 w-1.5 rounded-full ${name === 'LOUDNESS LEVEL' && !normalizeOn ? 'bg-white/20' : 'bg-acc shadow-acc'}`} />
            <div>
              <div className="text-[10px] font-semibold tracking-[0.18em] text-white/80">{name}</div>
              <div className="text-[9px] text-white/35">{sub}</div>
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  )
}

function RestoreSlider({ label, hint, value, disabled, onChange }) {
  return (
    <div className={`mb-2.5 ${disabled ? 'pointer-events-none opacity-35' : ''}`}>
      <div className="mb-1 flex items-baseline justify-between">
        <span className="text-[9px] font-semibold tracking-[0.18em] text-white/70">{label}</span>
        <span className="text-[8.5px] text-white/30">{hint} · {Math.round(value * 100)}%</span>
      </div>
      <input
        type="range"
        className="hslider w-full"
        min={0}
        max={1}
        step={0.01}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </div>
  )
}

function ToggleCard({ title, sub, on, onToggle }) {
  return (
    <button
      onClick={onToggle}
      className={`rounded-2xl border p-3 text-left transition-all duration-300 ${
        on ? 'border-acc/60 bg-white/[0.05] shadow-acc' : 'border-white/10 bg-white/[0.02] hover:border-white/25'
      }`}
    >
      <div className="mb-1.5 flex items-center justify-between">
        <span className={`text-[10px] font-bold tracking-[0.2em] ${on ? 'text-acc' : 'text-white/50'}`}>{title}</span>
        <span className={`relative h-4 w-7 rounded-full transition-colors ${on ? 'bg-acc' : 'bg-white/15'}`}>
          <motion.span
            layout
            transition={{ type: 'spring', stiffness: 500, damping: 32 }}
            className={`absolute top-0.5 h-3 w-3 rounded-full bg-white ${on ? 'right-0.5' : 'left-0.5'}`}
          />
        </span>
      </div>
      <div className="text-[9px] leading-relaxed text-white/35">{sub}</div>
    </button>
  )
}

/** Desktop slide-in drawer wrapper. */
export function EQPanel() {
  const { eqOpen, setEqOpen } = usePlayer()
  return (
    <AnimatePresence>
      {eqOpen && (
        <motion.aside
          initial={{ x: 300, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: 300, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 280, damping: 30 }}
          className="glass absolute bottom-0 right-0 top-0 z-20 flex w-[292px] flex-col gap-4 overflow-y-auto border-l border-white/10 p-5"
        >
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[11px] font-semibold tracking-[0.25em] text-white/85">SIGNAL CHAIN</div>
              <div className="text-[9px] tracking-[0.2em] text-white/30">REAL-TIME DSP · 32-BIT FLOAT</div>
            </div>
            <motion.button
              whileTap={{ scale: 0.85 }}
              onClick={() => setEqOpen(false)}
              className="rounded-lg p-1.5 text-white/40 transition-colors hover:bg-white/10 hover:text-white"
            >
              <I.Close className="h-4 w-4" />
            </motion.button>
          </div>
          <EQPanelContent />
        </motion.aside>
      )}
    </AnimatePresence>
  )
}
