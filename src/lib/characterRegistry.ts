import {
  BrowserCharacterRig,
  CharacterAction,
  CharacterOptions,
  createBrowserCharacter,
} from './browserCharacter';
import {createFemaleCharacter} from './femaleCharacter';
import {createJobCharacter, JOB_CONFIGS} from './jobCharacters';

export interface CharacterPresetSpec {
  id: string;
  name: string;
  role: string;
  defaultBodyColor: string;
  defaultAccentColor: string;
  defaultVisorColor: string;
  defaultSkinColor?: string;
  defaultShowJetpack?: boolean;
  defaultAction: CharacterAction;
  factory: (options: CharacterOptions, maxAnisotropy: number) => BrowserCharacterRig;
}

/**
 * Registry of playable/embeddable 3D browser characters.
 * Every character here is automatically bundled into the single
 * /character.js and /character-module.js files.
 */
export const CHARACTER_REGISTRY: CharacterPresetSpec[] = [
  {
    id: 'scout-bot',
    name: 'Scout Bot',
    role: 'Jetpack Robot',
    defaultBodyColor: '#e2e8f0',
    defaultAccentColor: '#f59e0b',
    defaultVisorColor: '#38bdf8',
    defaultShowJetpack: true,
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
    defaultShowJetpack: true,
    defaultAction: 'idle',
    factory: createFemaleCharacter,
  },
  {
    id: 'dock-worker',
    name: 'Dock Worker',
    role: 'Harbor Crew',
    defaultBodyColor: JOB_CONFIGS['dock-worker'].defaultBodyColor,
    defaultAccentColor: JOB_CONFIGS['dock-worker'].defaultAccentColor,
    defaultVisorColor: JOB_CONFIGS['dock-worker'].defaultVisorColor,
    defaultSkinColor: JOB_CONFIGS['dock-worker'].defaultSkinColor,
    defaultShowJetpack: false,
    defaultAction: 'idle',
    factory: (opts, aniso) => createJobCharacter('dock-worker', opts, aniso),
  },
  {
    id: 'captain',
    name: 'Captain',
    role: 'Harbor Officer',
    defaultBodyColor: JOB_CONFIGS.captain.defaultBodyColor,
    defaultAccentColor: JOB_CONFIGS.captain.defaultAccentColor,
    defaultVisorColor: JOB_CONFIGS.captain.defaultVisorColor,
    defaultSkinColor: JOB_CONFIGS.captain.defaultSkinColor,
    defaultShowJetpack: false,
    defaultAction: 'idle',
    factory: (opts, aniso) => createJobCharacter('captain', opts, aniso),
  },
  {
    id: 'chef',
    name: 'Chef',
    role: 'Street Cook',
    defaultBodyColor: JOB_CONFIGS.chef.defaultBodyColor,
    defaultAccentColor: JOB_CONFIGS.chef.defaultAccentColor,
    defaultVisorColor: JOB_CONFIGS.chef.defaultVisorColor,
    defaultSkinColor: JOB_CONFIGS.chef.defaultSkinColor,
    defaultShowJetpack: false,
    defaultAction: 'idle',
    factory: (opts, aniso) => createJobCharacter('chef', opts, aniso),
  },
  {
    id: 'medic',
    name: 'Medic',
    role: 'City Paramedic',
    defaultBodyColor: JOB_CONFIGS.medic.defaultBodyColor,
    defaultAccentColor: JOB_CONFIGS.medic.defaultAccentColor,
    defaultVisorColor: JOB_CONFIGS.medic.defaultVisorColor,
    defaultSkinColor: JOB_CONFIGS.medic.defaultSkinColor,
    defaultShowJetpack: false,
    defaultAction: 'idle',
    factory: (opts, aniso) => createJobCharacter('medic', opts, aniso),
  },
  {
    id: 'police',
    name: 'Officer',
    role: 'Patrol Police',
    defaultBodyColor: JOB_CONFIGS.police.defaultBodyColor,
    defaultAccentColor: JOB_CONFIGS.police.defaultAccentColor,
    defaultVisorColor: JOB_CONFIGS.police.defaultVisorColor,
    defaultSkinColor: JOB_CONFIGS.police.defaultSkinColor,
    defaultShowJetpack: false,
    defaultAction: 'idle',
    factory: (opts, aniso) => createJobCharacter('police', opts, aniso),
  },
  {
    id: 'firefighter',
    name: 'Firefighter',
    role: 'Fire Rescue',
    defaultBodyColor: JOB_CONFIGS.firefighter.defaultBodyColor,
    defaultAccentColor: JOB_CONFIGS.firefighter.defaultAccentColor,
    defaultVisorColor: JOB_CONFIGS.firefighter.defaultVisorColor,
    defaultSkinColor: JOB_CONFIGS.firefighter.defaultSkinColor,
    defaultShowJetpack: false,
    defaultAction: 'idle',
    factory: (opts, aniso) => createJobCharacter('firefighter', opts, aniso),
  },
  {
    id: 'mechanic',
    name: 'Mechanic',
    role: 'Boat & Auto Tech',
    defaultBodyColor: JOB_CONFIGS.mechanic.defaultBodyColor,
    defaultAccentColor: JOB_CONFIGS.mechanic.defaultAccentColor,
    defaultVisorColor: JOB_CONFIGS.mechanic.defaultVisorColor,
    defaultSkinColor: JOB_CONFIGS.mechanic.defaultSkinColor,
    defaultShowJetpack: false,
    defaultAction: 'idle',
    factory: (opts, aniso) => createJobCharacter('mechanic', opts, aniso),
  },
  {
    id: 'courier',
    name: 'Courier',
    role: 'Express Delivery',
    defaultBodyColor: JOB_CONFIGS.courier.defaultBodyColor,
    defaultAccentColor: JOB_CONFIGS.courier.defaultAccentColor,
    defaultVisorColor: JOB_CONFIGS.courier.defaultVisorColor,
    defaultSkinColor: JOB_CONFIGS.courier.defaultSkinColor,
    defaultShowJetpack: false,
    defaultAction: 'idle',
    factory: (opts, aniso) => createJobCharacter('courier', opts, aniso),
  },
  {
    id: 'barista',
    name: 'Barista',
    role: 'Café Staff',
    defaultBodyColor: JOB_CONFIGS.barista.defaultBodyColor,
    defaultAccentColor: JOB_CONFIGS.barista.defaultAccentColor,
    defaultVisorColor: JOB_CONFIGS.barista.defaultVisorColor,
    defaultSkinColor: JOB_CONFIGS.barista.defaultSkinColor,
    defaultShowJetpack: false,
    defaultAction: 'idle',
    factory: (opts, aniso) => createJobCharacter('barista', opts, aniso),
  },
  {
    id: 'scientist',
    name: 'Scientist',
    role: 'Marine Research',
    defaultBodyColor: JOB_CONFIGS.scientist.defaultBodyColor,
    defaultAccentColor: JOB_CONFIGS.scientist.defaultAccentColor,
    defaultVisorColor: JOB_CONFIGS.scientist.defaultVisorColor,
    defaultSkinColor: JOB_CONFIGS.scientist.defaultSkinColor,
    defaultShowJetpack: false,
    defaultAction: 'idle',
    factory: (opts, aniso) => createJobCharacter('scientist', opts, aniso),
  },
];

export function getCharacterSpec(id?: string): CharacterPresetSpec {
  if (!id) return CHARACTER_REGISTRY[0];
  return CHARACTER_REGISTRY.find((c) => c.id === id) ?? CHARACTER_REGISTRY[0];
}
