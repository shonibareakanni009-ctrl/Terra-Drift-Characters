import React, {useCallback, useState} from 'react';
import {Trash2} from 'lucide-react';
import {
  CustomGameConfig,
  loadSavedGames,
  removeSavedGame,
  upsertSavedGame,
} from '../lib/gameConfig';
import {extractPhotoWorldFromFile, PhotoWorldData} from '../lib/photoRelief';
import {buildWorldSpecFromPrompt} from '../lib/worldBlueprint';
import {GameStudioPanel} from './GameStudioPanel';
import {GameViewport3D} from './GameViewport3D';

interface GameStudioViewProps {
  onOpenControls: () => void;
}

export function GameStudioView({onOpenControls}: GameStudioViewProps) {
  const [savedGames, setSavedGames] = useState<CustomGameConfig[]>(() => loadSavedGames());
  const [draft, setDraft] = useState<CustomGameConfig>(() => loadSavedGames()[0]);
  const [activeConfig, setActiveConfig] = useState<CustomGameConfig>(() => loadSavedGames()[0]);
  const [worldSpec, setWorldSpec] = useState(() =>
    buildWorldSpecFromPrompt(loadSavedGames()[0].worldPrompt),
  );

  const [photoWorld, setPhotoWorld] = useState<PhotoWorldData | null>(null);
  const [usePhotoTerrain, setUsePhotoTerrain] = useState(false);
  const [buildVersion, setBuildVersion] = useState(1);

  const handleLaunchDraft = useCallback(() => {
    const cleanTitle = draft.title.trim() || 'Custom 3D Arena';
    const nextCfg = {...draft, title: cleanTitle};
    setDraft(nextCfg);
    setActiveConfig(nextCfg);
    setWorldSpec(buildWorldSpecFromPrompt(nextCfg.worldPrompt));
    setBuildVersion((v) => v + 1);
  }, [draft]);

  const handleSaveGame = useCallback(() => {
    const cleanTitle = draft.title.trim() || 'Custom 3D Arena';
    const isStarter = savedGames.some((g) => g.id === draft.id);
    const id = isStarter ? draft.id : draft.id || `custom-${Date.now()}`;
    const toSave: CustomGameConfig = {...draft, id, title: cleanTitle};
    const nextList = upsertSavedGame(savedGames, toSave);
    setSavedGames(nextList);
    setDraft(toSave);
    setActiveConfig(toSave);
    setWorldSpec(buildWorldSpecFromPrompt(toSave.worldPrompt));
    setBuildVersion((v) => v + 1);
  }, [draft, savedGames]);

  const handleCreateNewGame = () => {
    const fresh: CustomGameConfig = {
      id: `custom-${Date.now()}`,
      title: 'My Custom 3D Game',
      worldPrompt:
        'Forest glade at twilight with glowing fireflies and gentle mist.',
      genre: 'collect',
      targetCount: 8,
      hazardCount: 2,
      timeLimitSec: 90,
      physics: 'standard',
    };
    setDraft(fresh);
    setActiveConfig(fresh);
    setWorldSpec(buildWorldSpecFromPrompt(fresh.worldPrompt));
    setBuildVersion((v) => v + 1);
  };

  const handleSelectSavedGame = (game: CustomGameConfig) => {
    setDraft(game);
    setActiveConfig(game);
    setWorldSpec(buildWorldSpecFromPrompt(game.worldPrompt));
    setBuildVersion((v) => v + 1);
  };

  const handleDeleteSavedGame = (id: string) => {
    const nextList = removeSavedGame(savedGames, id);
    setSavedGames(nextList);
  };

  const handleUploadPhoto = async (file: File) => {
    try {
      const extracted = await extractPhotoWorldFromFile(file);
      setPhotoWorld(extracted);
      setUsePhotoTerrain(true);
      setBuildVersion((v) => v + 1);
    } catch {
      // Ignore invalid image selection
    }
  };

  const handleGameComplete = useCallback(
    (result: {won: boolean; score: number; elapsedSec: number}) => {
      if (!result.won) return;
      setSavedGames((prev) => {
        const existing = prev.find((g) => g.id === activeConfig.id);
        if (!existing) return prev;
        const bestScore = Math.max(existing.bestScore ?? 0, result.score);
        const bestTimeSec =
          existing.bestTimeSec !== undefined
            ? Math.min(existing.bestTimeSec, result.elapsedSec)
            : result.elapsedSec;
        return upsertSavedGame(prev, {
          ...existing,
          bestScore,
          bestTimeSec,
        });
      });
    },
    [activeConfig.id],
  );

  return (
    <div className="flex flex-col gap-10">
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-8">
          <GameViewport3D
            gameConfig={activeConfig}
            worldSpec={worldSpec}
            photoWorld={photoWorld}
            usePhotoTerrain={usePhotoTerrain}
            buildVersion={buildVersion}
            onGameComplete={handleGameComplete}
            onOpenControls={onOpenControls}
          />
        </div>

        <div className="lg:col-span-4">
          <GameStudioPanel
            draft={draft}
            onChangeDraft={setDraft}
            photoWorld={photoWorld}
            usePhotoTerrain={usePhotoTerrain}
            onTogglePhotoTerrain={(val) => {
              setUsePhotoTerrain(val);
              setBuildVersion((v) => v + 1);
            }}
            onUploadPhoto={(file) => void handleUploadPhoto(file)}
            onClearPhoto={() => {
              setPhotoWorld(null);
              setUsePhotoTerrain(false);
              setBuildVersion((v) => v + 1);
            }}
            onSaveGame={handleSaveGame}
            onLaunchDraft={handleLaunchDraft}
          />
        </div>
      </section>

      <section className="border-t border-white/10 pt-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-white">
              Saved 3D Games
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Load any preset or custom 3D game below, or create a brand new arena from scratch.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCreateNewGame}
            className="rounded-lg border border-white/15 bg-[#11151B] px-4 py-2 text-xs font-semibold text-white transition-colors hover:border-amber-500/50 whitespace-nowrap"
          >
            New Custom Game
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
          {savedGames.map((game) => {
            const isActive = activeConfig.id === game.id;
            const genreLabel =
              game.genre === 'flight'
                ? 'Airplane Flight'
                : game.genre === 'race'
                  ? 'Checkpoint Race'
                  : game.genre === 'survival'
                    ? 'Sentinel Dodge'
                    : 'Relic Hunt';

            return (
              <div
                key={game.id}
                className={`flex flex-col justify-between gap-3 rounded-xl border p-4 transition-colors ${
                  isActive
                    ? 'border-amber-500/60 bg-[#151A22]'
                    : 'border-white/10 bg-[#11151B]'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-display text-base font-semibold text-white">
                      {game.title}
                    </h3>
                    {savedGames.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleDeleteSavedGame(game.id)}
                        aria-label={`Delete ${game.title}`}
                        className="rounded p-1 text-slate-500 hover:bg-white/5 hover:text-red-400 shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    {genreLabel} ·{' '}
                    {game.genre === 'flight'
                      ? `${game.targetCount} rings · ${game.hazardCount} drones`
                      : game.genre === 'race'
                        ? `${game.raceLaps ?? 2} ${(game.raceLaps ?? 2) > 1 ? 'laps' : 'lap'} · ${game.targetCount} gates`
                        : `${game.targetCount} relics · ${game.hazardCount} sentinels`}{' '}
                    · {game.timeLimitSec}s
                  </p>
                  <p className="mt-2 line-clamp-2 text-xs text-slate-400 leading-relaxed">
                    {game.worldPrompt}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-3 border-t border-white/10 pt-3">
                  <span className="font-mono text-[11px] tabular-nums text-slate-400">
                    {game.bestScore !== undefined
                      ? `Best ${game.bestScore} pts · ${game.bestTimeSec ?? '--'}s`
                      : 'No record yet'}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleSelectSavedGame(game)}
                    className="rounded-md bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-amber-400 whitespace-nowrap shrink-0"
                  >
                    Load &amp; Play
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
