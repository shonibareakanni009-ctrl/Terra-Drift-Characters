import {
  BrowserCharacterRig,
  CharacterAction,
  CharacterOptions,
  createBrowserCharacter,
} from './browserCharacter';

export interface CharacterPresetSpec {
  id: string;
  name: string;
  role: string;
  defaultBodyColor: string;
  defaultAccentColor: string;
  defaultVisorColor: string;
  defaultAction: CharacterAction;
  factory: (options: CharacterOptions, maxAnisotropy: number) => BrowserCharacterRig;
}

/**
 * Registry of playable/embeddable 3D browser characters.
 * New custom characters described by the user are registered here so they work
 * identically in the /character studio and in the standalone /character.js script.
 */
export const CHARACTER_REGISTRY: CharacterPresetSpec[] = [
  {
    id: 'scout-bot',
    name: 'Scout Bot',
    role: 'Explorer Companion',
    defaultBodyColor: '#e2e8f0',
    defaultAccentColor: '#f59e0b',
    defaultVisorColor: '#38bdf8',
    defaultAction: 'idle',
    factory: createBrowserCharacter,
  },
];

export function getCharacterSpec(id?: string): CharacterPresetSpec {
  if (!id) return CHARACTER_REGISTRY[0];
  return CHARACTER_REGISTRY.find((c) => c.id === id) ?? CHARACTER_REGISTRY[0];
}
