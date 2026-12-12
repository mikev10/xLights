// Display-only default controls per effect. The addon does not expose effect settings yet, so these are a
// small fixed set that mirrors xLights' usual defaults; nothing here is written back.
export type Control =
  | { kind: 'slider'; label: string; min: number; max: number; value: number; unit?: string }
  | { kind: 'select'; label: string; value: string }
  | { kind: 'check'; label: string; value: boolean }

const s = (label: string, min: number, max: number, value: number, unit?: string): Control => ({ kind: 'slider', label, min, max, value, unit })
const o = (label: string, value: string): Control => ({ kind: 'select', label, value })
const c = (label: string, value: boolean): Control => ({ kind: 'check', label, value })

const TABLE: Record<string, Control[]> = {
  on: [s('Start intensity', 0, 100, 100, '%'), s('End intensity', 0, 100, 100, '%'), s('Cycles', 0, 20, 1)],
  off: [],
  colorwash: [s('Cycles', 0, 20, 1), c('Shimmer', false), c('Circular palette', false), o('Fade', 'None')],
  bars: [s('Bars', 1, 20, 1), s('Speed', 0, 50, 10), o('Direction', 'up'), c('Highlight', false), c('3D', false)],
  twinkle: [s('Lights', 2, 100, 3), s('Steps', 2, 400, 30), c('Strobe', false)],
  singlestrand: [o('Chase type', 'Left-Right'), s('Chases', 1, 20, 1), s('Chase size', 0, 100, 10, '%'), s('Speed', 0, 50, 10)],
  shimmer: [s('Duty factor', 1, 100, 50, '%'), s('Cycles', 0, 200, 10)],
  strobe: [s('Strobes', 1, 100, 3), s('Duration', 1, 100, 10), o('Type', 'White strobe')],
  fire: [s('Height', 1, 100, 50, '%'), s('Hue shift', 0, 100, 0), c('Grow with music', false)],
  meteors: [s('Count', 1, 100, 10), s('Length', 1, 100, 25, '%'), s('Speed', 0, 50, 10), o('Colours', 'Palette')],
  spirals: [s('Spirals', 1, 5, 1), s('Rotations', -50, 50, 1), s('Thickness', 0, 100, 50, '%'), o('Direction', 'Left')],
  pinwheel: [s('Arms', 1, 20, 3), s('Twist', -360, 360, 0), s('Thickness', 0, 100, 0, '%'), s('Speed', 0, 50, 10)],
  snowflakes: [s('Max flakes', 1, 20, 5), o('Type', 'Random'), s('Speed', 0, 50, 10)],
  butterfly: [o('Colours', 'Rainbow'), s('Style', 1, 10, 1), s('Chunks', 1, 10, 1), s('Speed', 0, 50, 10)],
  wave: [o('Wave type', 'Sine'), s('Speed', 0, 50, 10), s('Height', 0, 100, 50, '%'), s('Thickness', 0, 100, 5, '%')],
  fill: [s('Position', 0, 100, 0, '%'), c('Offset in pixels', false)],
  curtain: [o('Edge', 'left'), o('Effect', 'open'), s('Swag width', 0, 10, 3)],
  marquee: [s('Band size', 1, 100, 3), s('Skip size', 0, 100, 0), s('Speed', 0, 50, 10)],
  lightning: [s('Bolts', 1, 50, 10), c('Top to bottom', true)],
  fireworks: [s('Explosions', 1, 50, 16), s('Particles', 1, 150, 50), s('Velocity', 1, 10, 2)],
  vumeter: [o('Type', 'Spectrogram'), s('Bars', 1, 100, 6), s('Sensitivity', 0, 100, 70, '%')],
  pictures: [o('Image', '(none)'), o('Movement', 'None'), s('Speed', 0, 100, 10), c('Scale to fit', true)],
  text: [o('Text', '(empty)'), o('Font', 'Default'), o('Direction', 'left'), s('Speed', 0, 50, 10)],
  video: [o('File', '(none)'), c('Loop', false), s('Start offset', 0, 100, 0)],
  faces: [o('Face', '(none)'), o('Style', 'Auto'), c('Lights outline', true)],
  state: [o('State', '(none)'), o('Mode', 'Default')],
}
const GENERIC: Control[] = [s('Speed', 0, 50, 10), s('Brightness', 0, 100, 100, '%'), s('Repeat', 1, 20, 1)]
export const controlsFor = (effect: string): Control[] => TABLE[effect.toLowerCase().replace(/[^a-z0-9]/g, '')] ?? GENERIC
export const DEFAULT_PALETTE = ['#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ffffff', '#ff8000', '#00ffff', '#ff00ff']
