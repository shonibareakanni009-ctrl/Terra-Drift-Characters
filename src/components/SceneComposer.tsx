import React, {useRef, useState} from 'react';
import {ImagePlus, Play, Trash2, Upload} from 'lucide-react';
import {PhotoWorldData} from '../lib/photoRelief';

interface SceneComposerProps {
  prompt: string;
  onPromptChange: (value: string) => void;
  photoWorld: PhotoWorldData | null;
  renderMode: 'biome' | 'photo';
  photoReliefScale: number;
  onPhotoReliefScaleChange: (value: number) => void;
  onRenderModeChange: (mode: 'biome' | 'photo') => void;
  imageError: string | null;
  isPreparingImage: boolean;
  onUploadFile: (file: File) => void;
  onClearPhoto: () => void;
  onBuildWorld: () => void;
}

export function SceneComposer({
  prompt,
  onPromptChange,
  photoWorld,
  renderMode,
  photoReliefScale,
  onPhotoReliefScaleChange,
  onRenderModeChange,
  imageError,
  isPreparingImage,
  onUploadFile,
  onClearPhoto,
  onBuildWorld,
}: SceneComposerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    onUploadFile(files[0]);
  };

  return (
    <aside
      id="composer"
      className="flex h-full flex-col justify-between gap-5 rounded-xl border border-white/10 bg-[#11151B] p-5"
    >
      <div className="flex flex-col gap-5">
        <div>
          <h2 className="font-display text-lg font-semibold text-white">Scene Composer</h2>
          <p className="mt-1 text-xs text-slate-400 leading-relaxed">
            Describe a world or upload any photograph to walk across its 3D terrain immediately with WASD.
          </p>
        </div>

        {photoWorld && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-1 rounded-lg bg-[#090B0E] p-1 border border-white/10">
              <button
                type="button"
                onClick={() => onRenderModeChange('photo')}
                className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  renderMode === 'photo'
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Photo 3D Terrain
              </button>
              <button
                type="button"
                onClick={() => onRenderModeChange('biome')}
                className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  renderMode === 'biome'
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Procedural Biome
              </button>
            </div>

            {renderMode === 'photo' && (
              <div className="flex flex-col gap-1.5 rounded-lg border border-white/10 bg-[#090B0E] p-3">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="relief-depth" className="text-slate-300 font-medium">
                    3D Relief Depth
                  </label>
                  <span className="font-mono tabular-nums text-amber-400">
                    {photoReliefScale}m
                  </span>
                </div>
                <input
                  id="relief-depth"
                  type="range"
                  min={8}
                  max={38}
                  step={2}
                  value={photoReliefScale}
                  onChange={(e) => onPhotoReliefScaleChange(Number(e.target.value))}
                  className="w-full accent-amber-500 cursor-pointer"
                />
              </div>
            )}
          </div>
        )}

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="world-prompt" className="text-xs font-medium text-slate-200">
              Scene Description
            </label>
            <span className="font-mono text-[11px] tabular-nums text-slate-400">
              {prompt.trim().length} chars
            </span>
          </div>
          <textarea
            id="world-prompt"
            rows={4}
            value={prompt}
            onChange={(e) => onPromptChange(e.target.value)}
            placeholder="Misty pine forest at twilight with glowing fireflies, or red Martian canyon dunes at sunset..."
            className="w-full resize-none rounded-lg border border-white/10 bg-[#090B0E] p-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-500/60 focus:outline-none leading-relaxed"
          />
          <p className="text-[11px] text-slate-400">
            Keywords like alpine, coast, bamboo, desert, forest, monolith, night, rain, snow, or sunset shape the 3D world.
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-200">
              Photo to 3D Terrain <span className="text-slate-500">(optional)</span>
            </span>
            {photoWorld && (
              <span className="font-mono text-[11px] tabular-nums text-slate-400">
                {photoWorld.gridSize}x{photoWorld.gridSize} mesh
              </span>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => {
              handleFiles(e.target.files);
              e.target.value = '';
            }}
            className="sr-only"
          />

          {photoWorld ? (
            <div className="relative overflow-hidden rounded-lg border border-white/10 bg-[#090B0E]">
              <img
                src={photoWorld.previewDataUrl}
                alt="Uploaded photo 3D terrain texture"
                referrerPolicy="no-referrer"
                className="aspect-video w-full object-cover"
              />
              <div className="flex items-center justify-between gap-2 border-t border-white/10 px-3 py-2">
                <span className="truncate text-xs text-slate-300">{photoWorld.fileName}</span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="text-xs font-medium text-amber-400 hover:text-amber-300"
                  >
                    Replace
                  </button>
                  <button
                    type="button"
                    onClick={onClearPhoto}
                    aria-label="Remove uploaded photo"
                    className="rounded p-1 text-slate-400 hover:bg-white/5 hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={isPreparingImage}
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                handleFiles(e.dataTransfer.files);
              }}
              className={`flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-4 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                isDragging
                  ? 'border-amber-400 bg-amber-500/10'
                  : 'border-white/15 bg-[#090B0E] hover:border-white/30 hover:bg-white/[0.02]'
              } disabled:cursor-not-allowed disabled:opacity-60`}
            >
              {isPreparingImage ? (
                <>
                  <Upload className="h-5 w-5 animate-bounce text-amber-400" />
                  <span className="text-xs text-slate-300">Building 3D depth relief...</span>
                </>
              ) : (
                <>
                  <ImagePlus className="h-5 w-5 text-slate-400" />
                  <span className="text-xs font-medium text-slate-200">
                    Drop a photo or click to upload
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Converts image luminance &amp; horizon into walkable 3D terrain
                  </span>
                </>
              )}
            </button>
          )}

          {imageError && (
            <p className="text-xs text-red-400" role="alert">
              {imageError}
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-2 pt-2 border-t border-white/10">
        <button
          type="button"
          onClick={onBuildWorld}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-400 whitespace-nowrap"
        >
          <Play className="h-4 w-4 fill-current" />
          Generate 3D World
        </button>
        <p className="text-center text-[11px] text-slate-500">
          Real-time WebGL · WASD move · Drag or Arrows look
        </p>
      </div>
    </aside>
  );
}
