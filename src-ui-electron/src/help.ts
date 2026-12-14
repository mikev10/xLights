// All in-app help text lives here, in plain English.
export interface EffectHelp { what: string; when: string; tip: string }
export interface PanelHelp { title: string; body: string[] }

export type PanelTopic = 'effects' | 'preview' | 'timeline' | 'settings' | 'colours' | 'layer' | 'about'
export const PANEL_HELP: Record<PanelTopic, PanelHelp> = {
  settings: {
    title: 'Effect settings',
    body: [
      'These are the controls for the effect you picked on the timeline, such as speed or how many bars it draws.',
      'For now they show the usual starting values. Changing them arrives in a later version.',
    ],
  },
  colours: {
    title: 'Colours',
    body: [
      'The colours an effect uses. A ticked swatch is switched on, and the effect blends through the ticked colours in order.',
      'For now this shows the standard starting palette. Editing colours arrives in a later version.',
    ],
  },
  layer: {
    title: 'Layer',
    body: [
      'Several effects can sit on top of each other on the same prop, one per layer. This panel says how the selected one mixes with the ones beneath.',
      'It also shows when the effect starts and ends. Blending and fades are shown as defaults for now.',
    ],
  },
  about: {
    title: 'About this effect',
    body: ['A short, plain-English description of the effect you picked: what it does, when it suits, and one tip.', 'Click an effect in the Effects area, or select one on the timeline, to read about it.'],
  },
  effects: {
    title: 'Effects panel',
    body: [
      'This is your box of effects. Each one is a pattern of light, like a sparkle, a chase or a colour fade.',
      'Drag an effect onto a row in the timeline to place it. A ghost block shows exactly where it will land. Red means it cannot go there.',
      'Or click an effect once to pick it, then drag on an empty stretch of a row to draw it at the length you want.',
      'Hover an effect for a short explanation. Use the search box to find one by name.',
    ],
  },
  preview: {
    title: 'Preview',
    body: [
      'This is a picture of your display. Every dot is a light, and it shows the colours that light will have at the playhead time.',
      'Use the picker at the top to switch between your saved previews, for example a version without stars.',
      'After you edit, the preview refreshes by itself a moment later. "Rendering" means it is recalculating the lights.',
    ],
  },
  timeline: {
    title: 'Timeline',
    body: [
      'Each row is a prop or group, and each block is one effect that runs for that stretch of time. The red line is the playhead.',
      'Click a block to select it (Shift or Ctrl to select several). Drag it to move it, drag its left or right edge to change its length, press Delete to remove it.',
      'Blocks snap to timing marks, to neighbouring blocks and to the playhead. Hold Alt while dragging to turn snapping off.',
      'Ctrl+Z undoes, Ctrl+Y redoes, Ctrl+S saves. Mouse wheel scrolls up and down, Shift+wheel scrolls sideways, Ctrl+wheel zooms. While dragging an effect in, the wheel makes it longer or shorter. Shift+Right and Shift+Left make the selected effect longer or shorter, one timing mark at a time.',
    ],
  },
}

const E = (what: string, when: string, tip: string): EffectHelp => ({ what, when, tip })

const TABLE: Record<string, EffectHelp> = {
  on: E('Turns the lights on to a solid colour for the length of the block.', 'Use it for steady, simple lighting, such as a glowing outline or a held colour.', 'Make the start and end brightness different to fade the lights in or out.'),
  off: E('Keeps the lights dark for the length of the block.', 'Use it to cut a hole in a busy section or to hold a pause.', 'Placed on a higher layer it blacks out whatever is underneath.'),
  colorwash: E('Fills the whole prop with colour that can fade or slide between colours.', 'Great for backgrounds, slow mood changes and smooth transitions.', 'Pick two or three colours and set a long length for a gentle blend.'),
  bars: E('Draws stripes of colour that sweep across the prop.', 'Good for beats, rhythm and a classic moving-stripe look.', 'Try more bars at a slow speed for a candy-cane feel.'),
  butterfly: E('Swirling, mirrored patterns that look like butterfly wings.', 'Use on windows, big flat props and matrices when you want something colourful and busy.', 'Higher "style" numbers give very different shapes, so click through them.'),
  singlestrand: E('A chase: short bursts of light that run along each strand of lights.', 'Perfect for rooflines, outlines and arches to make light appear to travel.', 'Make the chase speed match the beat of the song.'),
  chase: E('A chase: short bursts of light that run along each strand of lights.', 'Perfect for rooflines, outlines and arches to make light appear to travel.', 'Make the chase speed match the beat of the song.'),
  twinkle: E('Random lights blink on and off like stars.', 'Use for trees, bushes and backgrounds that should feel alive.', 'Fewer, slower twinkles look calmer and more elegant.'),
  shimmer: E('Flickers all the lights on and off quickly, like a glitter effect.', 'Use for magical moments or to add sparkle to a sustained note.', 'Use a short duty cycle for fine glitter and a long one for flashes.'),
  strobe: E('Fast, harsh flashes of light.', 'Use for drops, hits and big finishes.', 'Use sparingly. Lots of strobing is tiring for viewers.'),
  fire: E('A flickering flame that rises from the bottom of the prop.', 'Great for tall props, columns and anything that should look warm and alive.', 'Lower the height so the flame only licks the lower part of the prop.'),
  meteors: E('Streaks of light with tails that fall across the prop, like shooting stars.', 'Use on trees, matrices and snowy scenes.', 'Set the direction to match the way you want things to fall.'),
  pinwheel: E('Coloured arms that spin around the middle of the prop.', 'Looks best on round things, like wreaths, mega trees and matrices.', 'Add a few arms and a slow speed for a gentle spin.'),
  spirals: E('Coloured spirals that wrap around the prop and travel along it.', 'Good for trees and tall cones.', 'Reverse the direction every other block to keep it interesting.'),
  shockwave: E('A ring of light that grows outward from a point, like a ripple from a drum hit.', 'Use for beats and drops on round or flat props.', 'Start small and grow large for an explosion feel.'),
  ripple: E('Rings or squares that spread out, like drops in water.', 'Use on matrices and large flat props.', 'Try the "draw" options for squares instead of circles.'),
  wave: E('A smooth wave of colour that rolls across the prop.', 'Good for flowing, musical sections.', 'Slow speed plus a wide wave looks like gentle water.'),
  plasma: E('Soft, swirling blobs of colour that drift and blend.', 'Use for dreamy backgrounds on matrices.', 'Pick colours that sit next to each other on the colour wheel for the nicest blend.'),
  morph: E('A line of light that moves from one position to another, leaving a trail.', 'Use for sweeping accents and swooshes.', 'Set different start and end positions to control the path.'),
  fan: E('Blades of light that open out like a hand fan.', 'Use on matrices, wreaths and large flat props.', 'Increase the number of blades for a busier look.'),
  galaxy: E('A spinning spiral of stars, like a galaxy.', 'Use on matrices as an eye-catching centrepiece.', 'Lower the radius so the spiral fits inside your prop.'),
  curtain: E('A curtain of colour that opens or closes from one side.', 'Use for reveals, transitions and intros.', 'Set it to open to reveal the next effect underneath.'),
  marquee: E('Bands of colour that march along the prop, like old theatre lights.', 'Use for outlines, borders and big arches.', 'Use a few bands with gaps for the classic marquee look.'),
  garlands: E('Hanging, swaying loops of light that look like decorations.', 'Good for matrices and windows in a festive scene.', 'Choose a style that suits the width of your prop.'),
  snowflakes: E('Snowflakes that drift down the prop.', 'Great for matrices and windows in winter scenes.', 'Use a slower speed and more flakes for a gentle snowfall.'),
  snowstorm: E('Streaks of white that fly across, like blowing snow.', 'Use on matrices and large props for a wintry mood.', 'Lengthen the tails for a stronger wind.'),
  text: E('Scrolls or shows words on a matrix.', 'Use for titles, greetings and song names.', 'Keep it short and large enough to read from the street.'),
  pictures: E('Shows an image or animated GIF on the prop.', 'Use for logos, characters and photos on matrices.', 'Use small, simple images for the best result on a low-resolution display.'),
  video: E('Plays a video clip on the prop.', 'Use for animations and ready-made visuals on matrices.', 'Video files are heavy. Keep clips short to keep things responsive.'),
  shader: E('Runs a small GPU program that draws a moving pattern.', 'Use for rich, detailed visuals that other effects cannot make.', 'Try different shaders and keep them on large flat props.'),
  vumeter: E('Bars that move with the loudness of the music.', 'Use on matrices and tall props to show the music.', 'Choose a type that suits the shape of your prop, such as bars for a tall column.'),
  faces: E('Makes a singing face move its mouth in time with the lyrics.', 'Use on face props such as pumpkins and snowmen.', 'It needs a timing track with lip-sync information to work well.'),
  state: E('Lights up named parts of a prop, such as a mouth or an eye.', 'Use on props that have defined states, like faces and characters.', 'Pick the state from the list that matches the part you want lit.'),
  lightning: E('A jagged bolt of light that flashes across the prop.', 'Use for scary moments and loud hits.', 'Use white or pale blue for the most realistic look.'),
  fireworks: E('Bursts of light that shoot up and explode into sparks.', 'Great for big finishes on matrices and trees.', 'Increase the number of explosions for a grand finale.'),
  kaleidoscope: E('Mirrors and repeats a pattern into a symmetrical design.', 'Use on matrices for hypnotic visuals.', 'Combine with a slow effect underneath.'),
  warp: E('Bends and stretches whatever is on the layer below it.', 'Use to add motion to another effect.', 'Put it on a layer above another effect. It does nothing on its own.'),
  fill: E('Gradually fills the prop with colour from one end to the other.', 'Use for builds and meters that rise.', 'Reverse the direction for a draining effect.'),
  lines: E('Straight lines of light that bounce or sweep around.', 'Use on matrices for a geometric look.', 'Set a small number of lines at a slow speed for a calm result.'),
  circles: E('Circles that grow, bounce or float around.', 'Use on matrices as bubbles or soft pops of colour.', 'Choose a radial pattern for a bullseye look.'),
  spirograph: E('Draws looping, flower-like curves.', 'Use on matrices for a classic, hypnotic pattern.', 'Small changes to the numbers make very different shapes. Experiment.'),
  tree: E('Effects drawn to suit a tree shape, such as ornaments and lights.', 'Use on mega trees and cones.', 'Set the number of branches to match your real tree.'),
  candle: E('A warm, flickering candle flame.', 'Use on candles, lanterns and lamp props.', 'Lower the wind for a calm flame.'),
  liquid: E('A swirling, liquid-like fill that sloshes around.', 'Use for flowing, organic backgrounds on matrices.', 'Slow movement and soft colours feel the most natural.'),
  life: E('Conway\'s Game of Life: cells that grow and fade by simple rules.', 'Use for a living, ever-changing pattern on a matrix.', 'Increase the cell size so you can see the shapes from far away.'),
  tendril: E('Wiggling vines of light that grow and twist.', 'Use on matrices for organic, creeping movement.', 'Slow tendrils with a long trail look the most graceful.'),
  shape: E('Draws a simple shape, such as a star, a heart or an emoji.', 'Use on matrices for icons that pop on the beat.', 'Pick a bold shape and a bright colour so it can be read from the street.'),
  music: E('Draws shapes and bars that move with the music.', 'Use on matrices when you want a music-reactive visual.', 'Choose the display type that suits the shape of your prop.'),
  piano: E('Shows piano keys lighting as notes play.', 'Use on matrices to show a keyboard.', 'Works best with a prepared timing track of the notes.'),
  glediator: E('Plays a pre-made animation file made in Glediator or Jinx.', 'Use when you already have animations in that format.', 'The file needs to match the size of your matrix.'),
  dmx: E('Sends exact control values to DMX gadgets, such as moving heads or fog machines.', 'Use for devices that are not made of plain lights.', 'Check the channel labels carefully. Wrong values can point a device the wrong way.'),
  servo: E('Moves a servo motor to a chosen position.', 'Use on props that move, like a waving arm.', 'Start with small movements to avoid straining the motor.'),
  duplicate: E('Copies another effect so you do not have to set it up twice.', 'Use when several props should look identical.', 'Point it at the original so edits to the original carry across.'),
  sketch: E('Draws a hand-made outline or path that is traced over time.', 'Use on matrices for logos and flowing line art.', 'Keep the sketch simple so it is clear from far away.'),
  strobeeffect: E('Fast, harsh flashes of light.', 'Use for drops and hits.', 'Use sparingly.'),
  movinghead: E('Controls a moving head light, its position, colour and beam.', 'Use for spotlights that sweep across the scene.', 'Set the position by preset so it points where you expect.'),
  guitar: E('Shows guitar strings or fret positions lighting as notes play.', 'Use on matrices as a music visual.', 'Needs timing information for the best result.'),
}

const GENERIC: EffectHelp = {
  what: 'A pattern of light that runs for the length of the block.',
  when: 'Place it on a prop at the time you want it to play.',
  tip: 'Drop it in, play the sequence, and adjust the length until it looks right.',
}

const key = (n: string) => n.toLowerCase().replace(/[^a-z0-9]/g, '')
export function helpFor(name: string): EffectHelp & { known: boolean } {
  const h = TABLE[key(name)]
  return h ? { ...h, known: true } : { ...GENERIC, known: false }
}
