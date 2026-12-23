export type GameGenre = 'collect' | 'survival' | 'race' | 'flight';
export type PhysicsPreset = 'standard' | 'low_g' | 'arcade';
export type RaceTrackStyle = 'gp_circuit' | 'mountain_switchback' | 'coastal_sprint';

export interface CustomGameConfig {
  id: string;
  title: string;
  worldPrompt: string;
  genre: GameGenre;
  targetCount: number;
  hazardCount: number;
  timeLimitSec: number;
  physics: PhysicsPreset;
  raceLaps?: number;
  trackStyle?: RaceTrackStyle;
  bestScore?: number;
  bestTimeSec?: number;
}

const STORAGE_KEY = 'terradrift_custom_games_v3';
const LEGACY_STORAGE_KEYS = [
  'terradrift_custom_games_v2',
  'terradrift_custom_games_v1',
];

export const STARTER_GAMES: CustomGameConfig[] = [
  {
    id: 'alpine-canyon-flight',
    title: 'Alpine Canyon Air Show',
    worldPrompt:
      'Sunlit alpine mountain ridge at golden hour with jagged granite peaks, pine forest valleys, and drifting snow.',
    genre: 'flight',
    targetCount: 12,
    hazardCount: 0,
    timeLimitSec: 115,
    physics: 'arcade',
  },
  {
    id: 'coastal-air-rally',
    title: 'Coastal Cliff Air Rally',
    worldPrompt:
      'Rugged basalt coastal cliffs overlooking ocean waves with sea mist in daylight.',
    genre: 'flight',
    targetCount: 10,
    hazardCount: 2,
    timeLimitSec: 110,
    physics: 'standard',
  },
  {
    id: 'alpine-pass-gp',
    title: 'Alpine Pass Grand Prix',
    worldPrompt:
      'Sunlit alpine mountain ridge at golden hour with jagged granite peaks, pine forest valleys, and drifting snow.',
    genre: 'race',
    targetCount: 10,
    hazardCount: 0,
    timeLimitSec: 120,
    physics: 'arcade',
    raceLaps: 2,
    trackStyle: 'mountain_switchback',
  },
  {
    id: 'coastal-headland-gp',
    title: 'Coastal Cliff Highway GP',
    worldPrompt:
      'Rugged basalt coastal cliffs overlooking ocean waves with sea mist in daylight.',
    genre: 'race',
    targetCount: 10,
    hazardCount: 0,
    timeLimitSec: 110,
    physics: 'arcade',
    raceLaps: 2,
    trackStyle: 'coastal_sprint',
  },
  {
    id: 'midnight-monolith-circuit',
    title: 'Midnight Express Circuit',
    worldPrompt:
      'Dark futuristic monolith plaza at night with glowing cyan beacons and falling rain.',
    genre: 'race',
    targetCount: 12,
    hazardCount: 0,
    timeLimitSec: 135,
    physics: 'arcade',
    raceLaps: 3,
    trackStyle: 'gp_circuit',
  },
  {
    id: 'alpine-relic-rush',
    title: 'Alpine Relic Rush',
    worldPrompt:
      'Sunlit alpine mountain ridge at golden hour with jagged granite peaks, pine forest valleys, and drifting snow.',
    genre: 'collect',
    targetCount: 10,
    hazardCount: 0,
    timeLimitSec: 90,
    physics: 'standard',
  },
  {
    id: 'monolith-sentinel-run',
    title: 'Obsidian Sentinel Escape',
    worldPrompt:
      'Dark futuristic monolith plaza at night with glowing cyan beacons and falling rain.',
    genre: 'survival',
    targetCount: 8,
    hazardCount: 5,
    timeLimitSec: 120,
    physics: 'arcade',
  },
];

export function loadSavedGames(): CustomGameConfig[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed as CustomGameConfig[];
      }
    }

    // Migrate any user-created custom games from previous versions
    for (const legacyKey of LEGACY_STORAGE_KEYS) {
      const legacyRaw = window.localStorage.getItem(legacyKey);
      if (legacyRaw) {
        const legacy = JSON.parse(legacyRaw);
        if (Array.isArray(legacy)) {
          const starterIds = new Set(STARTER_GAMES.map((g) => g.id));
          const customOnly = (legacy as CustomGameConfig[]).filter(
            (g) => !starterIds.has(g.id) && g.id.startsWith('custom-'),
          );
          const merged = [...customOnly, ...STARTER_GAMES];
          saveAllGames(merged);
          return merged;
        }
      }
    }
    return STARTER_GAMES;
  } catch {
    return STARTER_GAMES;
  }
}

export function saveAllGames(games: CustomGameConfig[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(games));
  } catch {
    // Ignore storage quota errors
  }
}

export function upsertSavedGame(
  games: CustomGameConfig[],
  game: CustomGameConfig,
): CustomGameConfig[] {
  const idx = games.findIndex((g) => g.id === game.id);
  const next =
    idx >= 0
      ? games.map((g, i) => (i === idx ? game : g))
      : [game, ...games];
  saveAllGames(next);
  return next;
}

export function removeSavedGame(
  games: CustomGameConfig[],
  id: string,
): CustomGameConfig[] {
  const next = games.filter((g) => g.id !== id);
  const finalList = next.length > 0 ? next : STARTER_GAMES;
  saveAllGames(finalList);
  return finalList;
}
