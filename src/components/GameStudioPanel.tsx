import React, {useRef} from 'react';
import {ImagePlus, Play, Save, Trash2} from 'lucide-react';
import {
  CustomGameConfig,
  GameGenre,
  PhysicsPreset,
  RaceTrackStyle,
} from '../lib/gameConfig';
import {PhotoWorldData} from '../lib/photoRelief';

interface GameStudioPanelProps {
  draft: CustomGameConfig;
  onChangeDraft: (next: CustomGameConfig) => void;
  photoWorld: PhotoWorldData | null;
  usePhotoTerrain: boolean;
  onTogglePhotoTerrain: (usePhoto: boolean) => void;
  onUploadPhoto: (file: File) => void;
  onClearPhoto: () => void;
  onSaveGame: () => void;
  onLaunchDraft: () => void;
}

const GENRE_OPTIONS: Array<{id: GameGenre; label: string}> = [
  {id: 'collect', label: 'Relic Hunt'},
  {id: 'survival', label: 'Sentinel Dodge'},
  {id: 'race', label: 'Checkpoint Race'},
  {id: 'flight', label: 'Airplane Flight'},
];

const PHYSICS_OPTIONS: Array<{id: PhysicsPreset; label: string}> = [
  {id: 'standard', label: 'Standard'},
  {id: 'low_g', label: 'Low-G Jump'},
  {id: 'arcade', label: 'High-Speed'},
];

const TRACK_STYLE_OPTIONS: Array<{id: RaceTrackStyle; label: string}> = [
  {id: 'gp_circuit', label: 'Grand Prix'},
  {id: 'mountain_switchback', label: 'Switchbacks'},
  {id: 'coastal_sprint', label: 'Coastal GP'},
];

export function GameStudioPanel({
  draft,
  onChangeDraft,
  photoWorld,
  usePhotoTerrain,
  onTogglePhotoTerrain,
  onUploadPhoto,
  onClearPhoto,
  onSaveGame,
  onLaunchDraft,
}: GameStudioPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <aside className="flex h-full flex-col justify-between gap-4 rounded-xl border border-white/10 bg-[#11151B] p-5">
      <div className="flex flex-col gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-white">
            Custom 3D Game Builder
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Define game rules, physics, and world setting—or upload a photo as your arena.
          </p>
        </div>

        {/* Title */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="game-title" className="text-xs font-medium text-slate-200">
            Game Title
          </label>
          <input
            id="game-title"
            type="text"
            value={draft.title}
            onChange={(e) => onChangeDraft({...draft, title: e.target.value})}
            placeholder="My Custom 3D Arena"
            className="h-9 rounded-lg border border-white/10 bg-[#090B0E] px-3 text-sm text-slate-100 focus:border-amber-500/60 focus:outline-none"
          />
        </div>

        {/* Game Genre */}
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-slate-200">Game Mode</span>
          <div className="grid grid-cols-2 gap-1 rounded-lg border border-white/10 bg-[#090B0E] p-1">
            {GENRE_OPTIONS.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() =>
                  onChangeDraft({
                    ...draft,
                    genre: g.id,
                    raceLaps: g.id === 'race' ? draft.raceLaps ?? 2 : draft.raceLaps,
                    trackStyle:
                      g.id === 'race' ? draft.trackStyle ?? 'gp_circuit' : draft.trackStyle,
                  })
                }
                className={`rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  draft.genre === g.id
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>
        </div>

        {/* Race Track Style & Laps when Race Mode is selected */}
        {draft.genre === 'race' && (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div className="sm:col-span-2 flex flex-col gap-1.5">
              <span className="text-xs font-medium text-slate-200">Circuit Layout</span>
              <div className="grid grid-cols-3 gap-1 rounded-lg border border-white/10 bg-[#090B0E] p-1">
                {TRACK_STYLE_OPTIONS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onChangeDraft({...draft, trackStyle: t.id})}
                    className={`rounded-md px-1.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      (draft.trackStyle ?? 'gp_circuit') === t.id
                        ? 'bg-slate-200 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-slate-200">Laps</span>
              <div className="grid grid-cols-3 gap-1 rounded-lg border border-white/10 bg-[#090B0E] p-1">
                {[1, 2, 3].map((laps) => (
                  <button
                    key={laps}
                    type="button"
                    onClick={() => onChangeDraft({...draft, raceLaps: laps})}
                    className={`rounded-md py-1 font-mono text-[11px] font-medium transition-colors ${
                      (draft.raceLaps ?? 2) === laps
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {laps}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* World Prompt */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="game-world-prompt" className="text-xs font-medium text-slate-200">
            Arena World Description
          </label>
          <textarea
            id="game-world-prompt"
            rows={3}
            value={draft.worldPrompt}
            onChange={(e) => onChangeDraft({...draft, worldPrompt: e.target.value})}
            placeholder="Desert sandstone canyons at sunset with dust..."
            className="w-full resize-none rounded-lg border border-white/10 bg-[#090B0E] p-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-500/60 focus:outline-none leading-relaxed"
          />
        </div>

        {/* Optional Photo Arena */}
        <div className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#090B0E] px-3 py-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUploadPhoto(f);
              e.target.value = '';
            }}
            className="sr-only"
          />
          {photoWorld ? (
            <>
              <button
                type="button"
                onClick={() => onTogglePhotoTerrain(!usePhotoTerrain)}
                className="flex items-center gap-2 text-xs text-slate-200 hover:text-white truncate"
              >
                <span
                  className={`inline-block h-2.5 w-2.5 rounded-sm ${
                    usePhotoTerrain ? 'bg-amber-500' : 'bg-slate-600'
                  }`}
                />
                <span className="truncate">
                  {usePhotoTerrain ? `Using photo: ${photoWorld.fileName}` : 'Use uploaded photo'}
                </span>
              </button>
              <button
                type="button"
                onClick={onClearPhoto}
                aria-label="Remove arena photo"
                className="p-1 text-slate-400 hover:text-red-400 shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex w-full items-center justify-center gap-2 py-0.5 text-xs font-medium text-slate-300 hover:text-white"
            >
              <ImagePlus className="h-4 w-4 text-slate-400" />
              Upload Photo as 3D Arena (Optional)
            </button>
          )}
        </div>

        {/* Sliders: Targets, Hazards, Time Limit */}
        <div className="grid grid-cols-3 gap-2.5">
          <div className="flex flex-col gap-1 rounded-lg border border-white/10 bg-[#090B0E] p-2.5">
            <span className="text-[11px] text-slate-400">
              {draft.genre === 'flight'
                ? 'Rings'
                : draft.genre === 'race'
                  ? 'Gates'
                  : 'Relics'}
            </span>
            <input
              type="number"
              min={3}
              max={20}
              value={draft.targetCount}
              onChange={(e) =>
                onChangeDraft({
                  ...draft,
                  targetCount: Math.max(3, Math.min(20, Number(e.target.value) || 3)),
                })
              }
              className="w-full bg-transparent font-mono text-sm font-semibold tabular-nums text-amber-400 focus:outline-none"
            />
          </div>

          <div className="flex flex-col gap-1 rounded-lg border border-white/10 bg-[#090B0E] p-2.5">
            <span className="text-[11px] text-slate-400">Sentinels</span>
            <input
              type="number"
              min={0}
              max={10}
              value={draft.hazardCount}
              onChange={(e) =>
                onChangeDraft({
                  ...draft,
                  hazardCount: Math.max(0, Math.min(10, Number(e.target.value) || 0)),
                })
              }
              className="w-full bg-transparent font-mono text-sm font-semibold tabular-nums text-red-400 focus:outline-none"
            />
          </div>

          <div className="flex flex-col gap-1 rounded-lg border border-white/10 bg-[#090B0E] p-2.5">
            <span className="text-[11px] text-slate-400">Seconds</span>
            <input
              type="number"
              min={30}
              max={240}
              step={5}
              value={draft.timeLimitSec}
              onChange={(e) =>
                onChangeDraft({
                  ...draft,
                  timeLimitSec: Math.max(30, Math.min(240, Number(e.target.value) || 60)),
                })
              }
              className="w-full bg-transparent font-mono text-sm font-semibold tabular-nums text-slate-100 focus:outline-none"
            />
          </div>
        </div>

        {/* Physics */}
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-slate-200">Movement Physics</span>
          <div className="grid grid-cols-3 gap-1 rounded-lg border border-white/10 bg-[#090B0E] p-1">
            {PHYSICS_OPTIONS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onChangeDraft({...draft, physics: p.id})}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  draft.physics === p.id
                    ? 'bg-slate-200 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Build & Save Actions */}
      <div className="flex items-center gap-2 pt-3 border-t border-white/10">
        <button
          type="button"
          onClick={onLaunchDraft}
          className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-amber-400 whitespace-nowrap"
        >
          <Play className="h-3.5 w-3.5 fill-current" />
          Build &amp; Play
        </button>
        <button
          type="button"
          onClick={onSaveGame}
          className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#090B0E] px-3.5 py-2.5 text-xs font-medium text-slate-200 transition-colors hover:border-white/30 hover:text-white whitespace-nowrap shrink-0"
        >
          <Save className="h-3.5 w-3.5" />
          Save
        </button>
      </div>
    </aside>
  );
}
