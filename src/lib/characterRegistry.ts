import {
  BrowserCharacterRig,
  CharacterAction,
  CharacterOptions,
  createBrowserCharacter,
} from './browserCharacter';
import {createFemaleCharacter} from './femaleCharacter';

export interface CharacterPresetSpec {
  id: string;
  name: string;
  role: string;
  defaultBodyColor: string;
  defaultAccentColor: string;
  defaultVisorColor: string;
  defaultSkinColor?: string;
  defaultAction: CharacterAction;
  factory: (options: CharacterOptions, maxAnisotropy: number) => BrowserCharacterRig;
}

/**
 * Registry of playable/embeddable 3D browser characters.
 * New custom characters are registered here so they are automatically bundled
 * into the single /character.js and /character-module.js files.
 */
export const CHARACTER_REGISTRY: CharacterPresetSpec[] = [
  {
    id: 'scout-bot',
    name: 'Scout Bot',
    role: 'Jetpack Robot',
    defaultBodyColor: '#e2e8f0',
    defaultAccentColor: '#f59e0b',
    defaultVisorColor: '#38bdf8',
    defaultAction: 'idle',
    factory: createBrowserCharacter,
  },
  {
    id: 'nova',
    name: 'Nova',
    role: 'Aero Runner',
    defaultBodyColor: '#2c3e55',
    defaultAccentColor: '#e15b64',
    defaultVisorColor: '#3d7a8a',
    defaultSkinColor: '#c68a5f',
    defaultAction: 'idle',
    factory: createFemaleCharacter,
  },
];

export function getCharacterSpec(id?: string): CharacterPresetSpec {
  if (!id) return CHARACTER_REGISTRY[0];
  return CHARACTER_REGISTRY.find((c) => c.id === id) ?? CHARACTER_REGISTRY[0];
}
