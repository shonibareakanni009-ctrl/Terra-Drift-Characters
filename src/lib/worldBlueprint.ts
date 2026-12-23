import {hashString} from './noise';

export type WorldBiome =
  | 'alpine'
  | 'coastal'
  | 'bamboo'
  | 'desert'
  | 'forest'
  | 'monolith';

export type TimeOfDay = 'dawn' | 'day' | 'golden' | 'twilight' | 'night';
export type WeatherType = 'clear' | 'mist' | 'rain' | 'snow' | 'fireflies' | 'dust';

export interface WorldSpec {
  id: string;
  title: string;
  seed: number;
  biome: WorldBiome;
  timeOfDay: TimeOfDay;
  weather: WeatherType;
  skyTopHex: string;
  skyHorizonHex: string;
  fogHex: string;
  fogDensity: number;
  sunHex: string;
  sunIntensity: number;
  sunElevationDeg: number;
  sunAzimuthDeg: number;
  hemiSkyHex: string;
  hemiGroundHex: string;
  groundPrimaryHex: string;
  groundSecondaryHex: string;
  groundPeakHex: string;
  waterEnabled: boolean;
  waterLevel: number;
  waterHex: string;
  terrainHeight: number;
  terrainFrequency: number;
  propCount: number;
  accentGlowHex: string;
}

const BIOME_DEFAULTS: Record<WorldBiome, Omit<WorldSpec, 'id' | 'title' | 'seed'>> = {
  alpine: {
    biome: 'alpine',
    timeOfDay: 'golden',
    weather: 'snow',
    skyTopHex: '#203858',
    skyHorizonHex: '#E8B88A',
    fogHex: '#CFA88B',
    fogDensity: 0.008,
    sunHex: '#FFD59E',
    sunIntensity: 2.35,
    sunElevationDeg: 18,
    sunAzimuthDeg: 28,
    hemiSkyHex: '#8FB8DE',
    hemiGroundHex: '#433A31',
    groundPrimaryHex: '#4E5D42',
    groundSecondaryHex: '#6F685E',
    groundPeakHex: '#EDF2F7',
    waterEnabled: true,
    waterLevel: -2.2,
    waterHex: '#1D4E68',
    terrainHeight: 24,
    terrainFrequency: 0.015,
    propCount: 165,
    accentGlowHex: '#F59E0B',
  },
  coastal: {
    biome: 'coastal',
    timeOfDay: 'day',
    weather: 'mist',
    skyTopHex: '#3B5368',
    skyHorizonHex: '#A7BCC9',
    fogHex: '#9EB3C0',
    fogDensity: 0.01,
    sunHex: '#E9F2FA',
    sunIntensity: 1.95,
    sunElevationDeg: 34,
    sunAzimuthDeg: -35,
    hemiSkyHex: '#A8C4D8',
    hemiGroundHex: '#2B3238',
    groundPrimaryHex: '#3D523A',
    groundSecondaryHex: '#2C3138',
    groundPeakHex: '#59616B',
    waterEnabled: true,
    waterLevel: 0.0,
    waterHex: '#124559',
    terrainHeight: 17,
    terrainFrequency: 0.019,
    propCount: 115,
    accentGlowHex: '#38BDF8',
  },
  bamboo: {
    biome: 'bamboo',
    timeOfDay: 'dawn',
    weather: 'fireflies',
    skyTopHex: '#29483B',
    skyHorizonHex: '#A9C7B1',
    fogHex: '#98B8A2',
    fogDensity: 0.016,
    sunHex: '#FFE4B5',
    sunIntensity: 1.75,
    sunElevationDeg: 22,
    sunAzimuthDeg: 25,
    hemiSkyHex: '#98C9A3',
    hemiGroundHex: '#273528',
    groundPrimaryHex: '#314C34',
    groundSecondaryHex: '#495843',
    groundPeakHex: '#5B6B4F',
    waterEnabled: false,
    waterLevel: -8,
    waterHex: '#234F46',
    terrainHeight: 6.5,
    terrainFrequency: 0.022,
    propCount: 240,
    accentGlowHex: '#F59E0B',
  },
  desert: {
    biome: 'desert',
    timeOfDay: 'golden',
    weather: 'dust',
    skyTopHex: '#533245',
    skyHorizonHex: '#E99B66',
    fogHex: '#D88D60',
    fogDensity: 0.0085,
    sunHex: '#FFC684',
    sunIntensity: 2.5,
    sunElevationDeg: 16,
    sunAzimuthDeg: 45,
    hemiSkyHex: '#F0AE84',
    hemiGroundHex: '#633722',
    groundPrimaryHex: '#C77A4B',
    groundSecondaryHex: '#9E4B2F',
    groundPeakHex: '#E09C67',
    waterEnabled: false,
    waterLevel: -10,
    waterHex: '#264653',
    terrainHeight: 15,
    terrainFrequency: 0.016,
    propCount: 100,
    accentGlowHex: '#FB923C',
  },
  forest: {
    biome: 'forest',
    timeOfDay: 'twilight',
    weather: 'fireflies',
    skyTopHex: '#182438',
    skyHorizonHex: '#5B7083',
    fogHex: '#435568',
    fogDensity: 0.014,
    sunHex: '#C7D8F2',
    sunIntensity: 1.4,
    sunElevationDeg: 19,
    sunAzimuthDeg: -40,
    hemiSkyHex: '#6E8CAE',
    hemiGroundHex: '#1E2A22',
    groundPrimaryHex: '#2B422B',
    groundSecondaryHex: '#3E4234',
    groundPeakHex: '#4B5746',
    waterEnabled: true,
    waterLevel: -2.0,
    waterHex: '#1B3A4B',
    terrainHeight: 11,
    terrainFrequency: 0.018,
    propCount: 190,
    accentGlowHex: '#34D399',
  },
  monolith: {
    biome: 'monolith',
    timeOfDay: 'night',
    weather: 'rain',
    skyTopHex: '#0A101D',
    skyHorizonHex: '#1F2F46',
    fogHex: '#18263A',
    fogDensity: 0.013,
    sunHex: '#9CC5FF',
    sunIntensity: 1.5,
    sunElevationDeg: 28,
    sunAzimuthDeg: -20,
    hemiSkyHex: '#466A99',
    hemiGroundHex: '#11161E',
    groundPrimaryHex: '#1B222C',
    groundSecondaryHex: '#252E3B',
    groundPeakHex: '#364152',
    waterEnabled: true,
    waterLevel: -1.5,
    waterHex: '#0E1C2B',
    terrainHeight: 5.5,
    terrainFrequency: 0.02,
    propCount: 90,
    accentGlowHex: '#38BDF8',
  },
};

export function applyTimeModifiers(spec: WorldSpec, timeOfDay: TimeOfDay): WorldSpec {
  const next = {...spec, timeOfDay};
  switch (timeOfDay) {
    case 'dawn':
      next.skyTopHex = '#2D3C5E';
      next.skyHorizonHex = '#F0A78B';
      next.fogHex = '#C98E7C';
      next.sunHex = '#FFC294';
      next.sunIntensity = 1.9;
      next.sunElevationDeg = 12;
      break;
    case 'day':
      next.skyTopHex = '#2D6296';
      next.skyHorizonHex = '#B8D4E8';
      next.fogHex = '#ACC6D9';
      next.sunHex = '#FFF6E5';
      next.sunIntensity = 2.45;
      next.sunElevationDeg = 46;
      break;
    case 'golden':
      next.skyTopHex = '#243656';
      next.skyHorizonHex = '#EFA971';
      next.fogHex = '#D29267';
      next.sunHex = '#FFCB80';
      next.sunIntensity = 2.35;
      next.sunElevationDeg = 15;
      break;
    case 'twilight':
      next.skyTopHex = '#151E33';
      next.skyHorizonHex = '#6D5C7D';
      next.fogHex = '#484561';
      next.sunHex = '#C9B8E8';
      next.sunIntensity = 1.35;
      next.sunElevationDeg = 10;
      break;
    case 'night':
      next.skyTopHex = '#070B14';
      next.skyHorizonHex = '#19253B';
      next.fogHex = '#121C2E';
      next.sunHex = '#B6D0FF';
      next.sunIntensity = 1.15;
      next.sunElevationDeg = 32;
      break;
  }
  return next;
}

export function applyWeatherModifiers(spec: WorldSpec, weather: WeatherType): WorldSpec {
  const next = {...spec, weather};
  switch (weather) {
    case 'clear':
      next.fogDensity = 0.0068;
      break;
    case 'mist':
      next.fogDensity = 0.0185;
      break;
    case 'rain':
      next.fogDensity = 0.0155;
      break;
    case 'snow':
      next.fogDensity = 0.0135;
      break;
    case 'fireflies':
      next.fogDensity = 0.012;
      break;
    case 'dust':
      next.fogDensity = 0.0145;
      break;
  }
  return next;
}

export function buildWorldSpecFromPrompt(promptText: string): WorldSpec {
  const lower = promptText.toLowerCase();
  const seed = hashString(promptText.trim() || 'terralive-default');

  let biome: WorldBiome = 'alpine';
  if (/(bamboo|kyoto|lantern|shrine|zen|temple)/.test(lower)) {
    biome = 'bamboo';
  } else if (/(coast|cliff|ocean|sea|basalt|wave|shore|fjord|island|beach)/.test(lower)) {
    biome = 'coastal';
  } else if (/(desert|sand|dune|canyon|mesa|mars|red rock|arid|sahara)/.test(lower)) {
    biome = 'desert';
  } else if (/(city|cyber|neon|tower|monolith|ruin|futur|obsidian|crystal)/.test(lower)) {
    biome = 'monolith';
  } else if (/(forest|wood|jungle|mushroom|glade|grove|moss|meadow)/.test(lower)) {
    biome = 'forest';
  } else if (/(mountain|alpine|ridge|peak|snow|glacier|summit|valley|hill)/.test(lower)) {
    biome = 'alpine';
  }

  const base = BIOME_DEFAULTS[biome];
  let spec: WorldSpec = {
    ...base,
    id: `world-${seed}`,
    title: promptText.trim().slice(0, 42) || 'Procedural Horizon',
    seed,
  };

  if (/(night|midnight|moon|star|dark)/.test(lower)) {
    spec = applyTimeModifiers(spec, 'night');
  } else if (/(twilight|dusk|evening|purple)/.test(lower)) {
    spec = applyTimeModifiers(spec, 'twilight');
  } else if (/(sunset|golden|amber|sundown)/.test(lower)) {
    spec = applyTimeModifiers(spec, 'golden');
  } else if (/(dawn|sunrise|morning)/.test(lower)) {
    spec = applyTimeModifiers(spec, 'dawn');
  } else if (/(noon|bright|sunny|midday|daylight)/.test(lower)) {
    spec = applyTimeModifiers(spec, 'day');
  }

  if (/(rain|storm|drizzle|wet|monsoon)/.test(lower)) {
    spec = applyWeatherModifiers(spec, 'rain');
  } else if (/(snow|blizzard|frost|winter|ice)/.test(lower)) {
    spec = applyWeatherModifiers(spec, 'snow');
    spec.groundPeakHex = '#F1F5F9';
  } else if (/(firefl|glow|bioluminesc|magic|lantern)/.test(lower)) {
    spec = applyWeatherModifiers(spec, 'fireflies');
  } else if (/(mist|fog|haze|cloud)/.test(lower)) {
    spec = applyWeatherModifiers(spec, 'mist');
  } else if (/(dust|sandstorm|heat)/.test(lower)) {
    spec = applyWeatherModifiers(spec, 'dust');
  } else if (/(clear|crisp)/.test(lower)) {
    spec = applyWeatherModifiers(spec, 'clear');
  }

  if (/(mars|martian|red planet)/.test(lower)) {
    spec.groundPrimaryHex = '#A84A2D';
    spec.groundSecondaryHex = '#7C321E';
    spec.groundPeakHex = '#C96A42';
    spec.skyTopHex = '#3D1E18';
    spec.skyHorizonHex = '#D27750';
    spec.fogHex = '#B86242';
  }

  return spec;
}

export function applySteeringPatch(current: WorldSpec, command: string): WorldSpec {
  const lower = command.toLowerCase();
  let next = {...current};

  if (/(night|dark|moon|star)/.test(lower)) {
    next = applyTimeModifiers(next, 'night');
  } else if (/(twilight|dusk)/.test(lower)) {
    next = applyTimeModifiers(next, 'twilight');
  } else if (/(sunset|golden|alpenglow|warm)/.test(lower)) {
    next = applyTimeModifiers(next, 'golden');
  } else if (/(dawn|morning|sunrise)/.test(lower)) {
    next = applyTimeModifiers(next, 'dawn');
  } else if (/(day|sunlight|bright|noon)/.test(lower)) {
    next = applyTimeModifiers(next, 'day');
  }

  if (/(rain|storm|squall)/.test(lower)) {
    next = applyWeatherModifiers(next, 'rain');
  } else if (/(snow|blizzard|flurr)/.test(lower)) {
    next = applyWeatherModifiers(next, 'snow');
  } else if (/(mist|fog|haze)/.test(lower)) {
    next = applyWeatherModifiers(next, 'mist');
  } else if (/(firefl|glow|spark)/.test(lower)) {
    next = applyWeatherModifiers(next, 'fireflies');
  } else if (/(dust|sand)/.test(lower)) {
    next = applyWeatherModifiers(next, 'dust');
  } else if (/(clear|calm|open)/.test(lower)) {
    next = applyWeatherModifiers(next, 'clear');
  }

  return next;
}
