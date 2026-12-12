// Effects are grouped into families; each family gets one muted hue on the timeline.
const F: Record<string, string[]> = {
  colour: ['on', 'off', 'colorwash', 'fill', 'adjust', 'shader', 'plasma'],
  chase: ['singlestrand', 'chase', 'marquee', 'bars', 'wave', 'curtain', 'morph', 'lines', 'garlands'],
  sparkle: ['twinkle', 'shimmer', 'strobe', 'lightning', 'fireworks', 'meteors', 'snowflakes', 'snowstorm', 'fire', 'candle'],
  shape: ['circles', 'spirals', 'spirograph', 'pinwheel', 'fan', 'galaxy', 'kaleidoscope', 'shockwave', 'ripple', 'butterfly', 'tendril', 'liquid', 'life', 'tree', 'shape', 'warp', 'sketch'],
  media: ['pictures', 'video', 'text', 'faces', 'glediator'],
  music: ['vumeter', 'music', 'musiceffect', 'piano', 'guitar'],
  control: ['dmx', 'servo', 'movinghead', 'state', 'duplicate'],
}
const HUE: Record<string, number> = { colour: 205, chase: 160, sparkle: 45, shape: 275, media: 330, music: 15, control: 220, other: 200 }
const BY = new Map<string, string>(); for (const [f, l] of Object.entries(F)) for (const n of l) BY.set(n, f)
export const familyOf = (name: string) => BY.get(name.toLowerCase().replace(/[^a-z0-9]/g, '')) ?? 'other'
export const familyHue = (name: string) => HUE[familyOf(name)]
