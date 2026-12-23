import {
  BrowserCharacterRig,
  CharacterAction,
  CharacterOptions,
  createBrowserCharacter,
} from '../lib/browserCharacter';
import {
  CHARACTER_REGISTRY,
  CharacterPresetSpec,
  getCharacterSpec,
} from '../lib/characterRegistry';

/**
 * Create any registered character rig directly for a Three.js game scene
 * (player avatar or civilian NPC) with zero extra WebGLRenderer overhead.
 */
export function createCharacter(
  characterId?: string,
  options: CharacterOptions = {},
  maxAnisotropy = 4,
): BrowserCharacterRig {
  const spec = getCharacterSpec(characterId);
  return spec.factory(
    {
      bodyColor: options.bodyColor ?? spec.defaultBodyColor,
      accentColor: options.accentColor ?? spec.defaultAccentColor,
      visorColor: options.visorColor ?? spec.defaultVisorColor,
      skinColor: options.skinColor ?? spec.defaultSkinColor,
      showJetpack: options.showJetpack,
      isSoftwareGl: options.isSoftwareGl,
    },
    maxAnisotropy,
  );
}

export {
  CHARACTER_REGISTRY,
  createBrowserCharacter,
  getCharacterSpec,
};

export type {
  BrowserCharacterRig,
  CharacterAction,
  CharacterOptions,
  CharacterPresetSpec,
};
