import React, {useCallback, useEffect, useState} from 'react';
import {BookOpen, Check, Compass, Copy} from 'lucide-react';
import {CharacterStudioView} from './components/CharacterStudioView';
import {ControlsModal} from './components/ControlsModal';
import {DocsView} from './components/DocsView';
import {GameStudioView} from './components/GameStudioView';
import {SceneComposer} from './components/SceneComposer';
import {WorldViewport3D} from './components/WorldViewport3D';
import {DEFAULT_QUICK_STEERS, STARTER_WORLDS, StarterWorld} from './data/starterWorlds';
import {
  extractPhotoWorldData,
  extractPhotoWorldFromFile,
  PhotoWorldData,
} from './lib/photoRelief';
import {
  applySteeringPatch,
  applyTimeModifiers,
  applyWeatherModifiers,
  buildWorldSpecFromPrompt,
  TimeOfDay,
  WeatherType,
  WorldSpec,
} from './lib/worldBlueprint';

type AppRoute = '/' | '/game' | '/character' | '/doc';

function getCurrentRoute(): AppRoute {
  if (window.location.pathname.startsWith('/game')) return '/game';
  if (window.location.pathname.startsWith('/character')) return '/character';
  if (window.location.pathname.startsWith('/doc')) return '/doc';
  return '/';
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => getCurrentRoute());

  const [selectedWorld, setSelectedWorld] = useState<StarterWorld>(STARTER_WORLDS[0]);
  const [prompt, setPrompt] = useState<string>(STARTER_WORLDS[0].prompt);
  const [worldSpec, setWorldSpec] = useState<WorldSpec>(() =>
    buildWorldSpecFromPrompt(STARTER_WORLDS[0].prompt),
  );
  const [photoWorld, setPhotoWorld] = useState<PhotoWorldData | null>(null);
  const [renderMode, setRenderMode] = useState<'biome' | 'photo'>('biome');
  const [photoReliefScale, setPhotoReliefScale] = useState(22);
  const [worldBuildVersion, setWorldBuildVersion] = useState(1);

  const [imageError, setImageError] = useState<string | null>(null);
  const [isPreparingImage, setIsPreparingImage] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [brokenThumbs, setBrokenThumbs] = useState<Record<string, boolean>>({});
  const [copyAllSignal, setCopyAllSignal] = useState(0);
  const [docsCopied, setDocsCopied] = useState(false);

  const handleCopyAllDone = useCallback((ok: boolean) => {
    if (!ok) return;
    setDocsCopied(true);
    window.setTimeout(() => setDocsCopied(false), 1800);
  }, []);

  useEffect(() => {
    const onPopState = () => setRoute(getCurrentRoute());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((nextRoute: AppRoute, hash?: string) => {
    const targetUrl = hash ? `${nextRoute}${hash}` : nextRoute;
    if (window.location.pathname !== nextRoute) {
      window.history.pushState(null, '', targetUrl);
    }
    setRoute(nextRoute);
    if (hash) {
      window.requestAnimationFrame(() => {
        document.querySelector(hash)?.scrollIntoView({behavior: 'smooth'});
      });
    } else {
      window.scrollTo({top: 0, behavior: 'smooth'});
    }
  }, []);

  const handleBuildWorld = useCallback(() => {
    const nextSpec = buildWorldSpecFromPrompt(prompt);
    setWorldSpec(nextSpec);
    if (renderMode === 'photo' && !photoWorld) {
      setRenderMode('biome');
    }
    setWorldBuildVersion((v) => v + 1);
  }, [prompt, renderMode, photoWorld]);

  const handleUploadFile = async (file: File) => {
    setImageError(null);
    setIsPreparingImage(true);
    try {
      const extracted = await extractPhotoWorldFromFile(file);
      setPhotoWorld(extracted);
      setRenderMode('photo');
      setWorldBuildVersion((v) => v + 1);
    } catch (err) {
      setImageError(err instanceof Error ? err.message : 'Failed to process photo.');
    } finally {
      setIsPreparingImage(false);
    }
  };

  const handleClearPhoto = () => {
    setPhotoWorld(null);
    setRenderMode('biome');
    setWorldBuildVersion((v) => v + 1);
  };

  const handleSelectStarterWorld = (world: StarterWorld, asPhoto = false) => {
    setSelectedWorld(world);
    setPrompt(world.prompt);
    const nextSpec = buildWorldSpecFromPrompt(world.prompt);
    setWorldSpec(nextSpec);

    if (asPhoto) {
      setIsPreparingImage(true);
      void extractPhotoWorldData(world.imagePath, `${world.id}.jpg`)
        .then((extracted) => {
          setPhotoWorld(extracted);
          setRenderMode('photo');
          setWorldBuildVersion((v) => v + 1);
        })
        .catch(() => {
          setRenderMode('biome');
          setWorldBuildVersion((v) => v + 1);
        })
        .finally(() => setIsPreparingImage(false));
    } else {
      setRenderMode('biome');
      setWorldBuildVersion((v) => v + 1);
    }
  };

  const handleSteerWorld = useCallback((command: string) => {
    setWorldSpec((prev) => applySteeringPatch(prev, command));
  }, []);

  const handleSelectTimeOfDay = useCallback((time: TimeOfDay) => {
    setWorldSpec((prev) => applyTimeModifiers(prev, time));
  }, []);

  const handleSelectWeather = useCallback((weather: WeatherType) => {
    setWorldSpec((prev) => applyWeatherModifiers(prev, weather));
  }, []);

  return (
    <div className="min-h-screen bg-[#090B0E] text-slate-100 flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="border-b border-white/10 bg-[#090B0E]/95">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-8 px-6 py-4">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigate('/');
            }}
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            TerraDrift
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400">
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                navigate('/');
              }}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                route === '/' ? 'text-white' : 'hover:text-white'
              }`}
            >
              Explorer
            </a>
            <a
              href="/game"
              onClick={(e) => {
                e.preventDefault();
                navigate('/game');
              }}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                route === '/game' ? 'text-amber-400' : 'hover:text-white'
              }`}
            >
              Game Studio
            </a>
            <a
              href="/character"
              onClick={(e) => {
                e.preventDefault();
                navigate('/character');
              }}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                route === '/character' ? 'text-amber-400' : 'hover:text-white'
              }`}
            >
              Character .js
            </a>
            <a
              href="/doc"
              onClick={(e) => {
                e.preventDefault();
                navigate('/doc');
              }}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                route === '/doc' ? 'text-amber-400' : 'hover:text-white'
              }`}
            >
              Docs
            </a>
            <a
              href="/#worlds"
              onClick={(e) => {
                e.preventDefault();
                navigate('/', '#worlds');
              }}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Starter Worlds
            </a>
            <button
              type="button"
              onClick={() => setControlsOpen(true)}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Controls
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {route === '/doc' ? (
              <button
                type="button"
                onClick={() => setCopyAllSignal((n) => n + 1)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  docsCopied
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                }`}
              >
                {docsCopied ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Copied All Docs
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy All Docs
                  </>
                )}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => navigate('/doc')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#11151B] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-amber-500/50 hover:text-white whitespace-nowrap shrink-0"
                >
                  <BookOpen className="h-3.5 w-3.5 text-amber-400" />
                  Docs
                </button>
                {route === '/game' ? (
                  <button
                    type="button"
                    onClick={() => navigate('/')}
                    className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-amber-400 whitespace-nowrap shrink-0"
                  >
                    World Explorer
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => navigate('/game')}
                    className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-amber-400 whitespace-nowrap shrink-0"
                  >
                    Create 3D Game
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Compact nav strip on narrow viewports so all pages stay one click away */}
        <nav className="flex md:hidden items-center gap-4 overflow-x-auto border-t border-white/10 px-6 py-2.5 text-xs font-medium text-slate-400">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigate('/');
            }}
            className={`whitespace-nowrap shrink-0 ${route === '/' ? 'text-white' : 'hover:text-white'}`}
          >
            Explorer
          </a>
          <a
            href="/game"
            onClick={(e) => {
              e.preventDefault();
              navigate('/game');
            }}
            className={`whitespace-nowrap shrink-0 ${route === '/game' ? 'text-amber-400' : 'hover:text-white'}`}
          >
            Game Studio
          </a>
          <a
            href="/character"
            onClick={(e) => {
              e.preventDefault();
              navigate('/character');
            }}
            className={`whitespace-nowrap shrink-0 ${route === '/character' ? 'text-amber-400' : 'hover:text-white'}`}
          >
            Character .js
          </a>
          <a
            href="/doc"
            onClick={(e) => {
              e.preventDefault();
              navigate('/doc');
            }}
            className={`whitespace-nowrap shrink-0 ${route === '/doc' ? 'text-amber-400' : 'hover:text-white'}`}
          >
            Docs
          </a>
        </nav>
      </header>

      <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-10 px-6 py-6">
        {route === '/doc' ? (
          <DocsView
            onOpenCharacterStudio={() => navigate('/character')}
            copyAllSignal={copyAllSignal}
            onCopyAllDone={handleCopyAllDone}
          />
        ) : route === '/character' ? (
          <CharacterStudioView />
        ) : route === '/game' ? (
          <GameStudioView onOpenControls={() => setControlsOpen(true)} />
        ) : (
          <>
            <section
              id="viewport"
              className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch"
            >
              <div className="lg:col-span-8">
                <WorldViewport3D
                  worldSpec={worldSpec}
                  photoWorld={photoWorld}
                  renderMode={renderMode}
                  photoReliefScale={photoReliefScale}
                  worldBuildVersion={worldBuildVersion}
                  quickSteers={selectedWorld.quickSteers ?? DEFAULT_QUICK_STEERS}
                  onSteerWorld={handleSteerWorld}
                  onSelectTimeOfDay={handleSelectTimeOfDay}
                  onSelectWeather={handleSelectWeather}
                  onOpenControls={() => setControlsOpen(true)}
                />
              </div>

              <div className="lg:col-span-4">
                <SceneComposer
                  prompt={prompt}
                  onPromptChange={setPrompt}
                  photoWorld={photoWorld}
                  renderMode={renderMode}
                  photoReliefScale={photoReliefScale}
                  onPhotoReliefScaleChange={setPhotoReliefScale}
                  onRenderModeChange={(mode) => {
                    setRenderMode(mode);
                    setWorldBuildVersion((v) => v + 1);
                  }}
                  imageError={imageError}
                  isPreparingImage={isPreparingImage}
                  onUploadFile={(file) => void handleUploadFile(file)}
                  onClearPhoto={handleClearPhoto}
                  onBuildWorld={handleBuildWorld}
                />
              </div>
            </section>

            <section id="worlds" className="border-t border-white/10 pt-8">
              <div className="flex flex-wrap items-baseline justify-between gap-4">
                <div>
                  <h2 className="font-display text-xl font-semibold text-white">
                    Starter Environments
                  </h2>
                  <p className="mt-1 text-sm text-slate-400">
                    Enter any world as a procedural 3D biome or project its starter photograph into walkable 3D terrain.
                  </p>
                </div>
                <span className="text-xs text-slate-400">
                  WebGL 3D Engine · Instant WASD Navigation
                </span>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-3">
                {STARTER_WORLDS.map((world) => {
                  const isSelected = selectedWorld.id === world.id;
                  const broken = brokenThumbs[world.id];
                  return (
                    <div
                      key={world.id}
                      className={`flex flex-col overflow-hidden rounded-xl border transition-colors ${
                        isSelected
                          ? 'border-amber-500/60 bg-[#151A22]'
                          : 'border-white/10 bg-[#11151B]'
                      }`}
                    >
                      <div className="relative aspect-video w-full overflow-hidden bg-[#090B0E]">
                        {!broken ? (
                          <img
                            src={world.imagePath}
                            alt={world.title}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setBrokenThumbs((prev) => ({...prev, [world.id]: true}))
                            }
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#161D26] to-[#090B0E]">
                            <Compass className="h-8 w-8 text-slate-600" aria-hidden="true" />
                          </div>
                        )}
                      </div>
                      <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                        <div>
                          <h3 className="font-display text-base font-semibold text-white">
                            {world.title}
                          </h3>
                          <p className="mt-0.5 text-xs text-slate-400">
                            {world.location} · Interactive 3D
                          </p>
                          <p className="mt-2 line-clamp-2 text-xs text-slate-400 leading-relaxed">
                            {world.prompt}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 pt-2 border-t border-white/10">
                          <button
                            type="button"
                            onClick={() => handleSelectStarterWorld(world, false)}
                            className="flex-1 rounded-md bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-amber-400 whitespace-nowrap"
                          >
                            Explore Biome
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSelectStarterWorld(world, true)}
                            className="flex-1 rounded-md border border-white/15 bg-[#090B0E] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-white/30 hover:text-white whitespace-nowrap"
                          >
                            Walk Photo 3D
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </>
        )}
      </main>

      <footer className="border-t border-white/10 bg-[#090B0E] py-5">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-6 text-xs text-slate-500">
          <span>TerraDrift · Interactive 3D World Explorer &amp; Game Studio</span>
          <span>WASD movement · Drag or Arrow look · Space jump · Shift sprint</span>
        </div>
      </footer>

      <ControlsModal open={controlsOpen} onClose={() => setControlsOpen(false)} />
    </div>
  );
}
