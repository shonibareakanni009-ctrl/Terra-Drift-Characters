export interface StarterWorld {
  id: string;
  title: string;
  location: string;
  imagePath: string;
  prompt: string;
  quickSteers: Array<{
    keyLabel: string;
    label: string;
    prompt: string;
  }>;
}

export const STARTER_WORLDS: StarterWorld[] = [
  {
    id: 'alpine-ridge',
    title: 'Sunlit Alpine Ridge',
    location: 'High Granite Traverse',
    imagePath: '/src/assets/images/world_alpine_ridge_1796774658040.jpg',
    prompt:
      'Sunlit alpine mountain ridge at golden hour with jagged granite peaks, pine forest valleys below, alpine lake, and drifting snow.',
    quickSteers: [
      {
        keyLabel: 'E',
        label: 'Snowfall',
        prompt: 'snow',
      },
      {
        keyLabel: 'Q',
        label: 'Golden Hour',
        prompt: 'golden hour clear',
      },
      {
        keyLabel: 'R',
        label: 'Moonlit Night',
        prompt: 'night snow',
      },
    ],
  },
  {
    id: 'coastal-cliffs',
    title: 'Nordic Basalt Cliffs',
    location: 'North Atlantic Headland',
    imagePath: '/src/assets/images/world_coastal_cliffs_1796774657890.jpg',
    prompt:
      'Rugged dark basalt coastal cliffs overlooking animated ocean waves, sea mist, and windswept highland terrain in daylight.',
    quickSteers: [
      {
        keyLabel: 'E',
        label: 'Storm Rain',
        prompt: 'rain storm',
      },
      {
        keyLabel: 'Q',
        label: 'Sunset Surf',
        prompt: 'sunset clear',
      },
      {
        keyLabel: 'R',
        label: 'Dense Fog',
        prompt: 'mist fog',
      },
    ],
  },
  {
    id: 'bamboo-grove',
    title: 'Kyoto Bamboo Sanctuary',
    location: 'Misty Stone Walkway',
    imagePath: '/src/assets/images/world_bamboo_grove_1796774658327.jpg',
    prompt:
      'Towering emerald bamboo grove in Kyoto at dawn with glowing stone lanterns, soft morning mist, and drifting fireflies.',
    quickSteers: [
      {
        keyLabel: 'E',
        label: 'Fireflies',
        prompt: 'twilight fireflies',
      },
      {
        keyLabel: 'Q',
        label: 'Morning Sun',
        prompt: 'dawn clear',
      },
      {
        keyLabel: 'R',
        label: 'Warm Rain',
        prompt: 'rain',
      },
    ],
  },
];

export const DEFAULT_QUICK_STEERS = STARTER_WORLDS[0].quickSteers;
