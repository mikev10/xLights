/** Plain-English display labels. The engine's labels are the originals from the desktop app; some are abbreviations a beginner cannot read.
 *  Applied at display time only (the full engine label stays in the tooltip). Per-key overrides first, then word fixes. */
const BY_KEY: Record<string, string> = {
  E_SLIDER_Bars_BarCount: 'Palette repeats', E_SLIDER_Spirals_Count: 'Palette repeats',
  E_SPINCTRL_NthChannel: 'Every Nth channel',
  B_CHECKBOX_OverlayBkg: 'Persistent (keep the previous frame)', B_CHOICE_PerPreviewCamera: 'Camera (3D previews)',
  E_SPINCTRL_Duplicate_Layer: 'Layer to copy',
  E_CHOICE_Faces_Eyes: 'Eyes', E_TEXTCTRL_Faces_FrameRateAdj: 'Frame rate adjustment', E_TEXTCTRL_Pictures_FrameRateAdj: 'Frame rate adjustment',
  E_SLIDER_Life_Count: 'Starting cells', E_SLIDER_Life_Seed: 'Rules',
  E_CHOICE_ParticleType: 'Particle type',
  E_SLIDER_Pinwheel_Thickness: 'Thickness',
  E_TEXTCTRL_Ripple_FilterLabel: 'Only timing labels matching', E_TEXTCTRL_Shockwave_FilterLabel: 'Only timing labels matching', E_TEXTCTRL_Shape_FilterLabel: 'Only timing labels matching', E_TEXTCTRL_Filter: 'Only timing labels matching',
  E_CHECKBOX_Shape_FilterReg: 'Label match is a pattern (regex)',
  E_TEXTCTRL_EndValue: 'End value', E_TEXTCTRL_Servo: 'Start value',
  E_CHOICE_SingleStrand_FX: 'Pattern', E_CHOICE_Fade_Type: 'Fade type', E_TEXTCTRL_Chase_Offset: 'Chase offset',
  E_TEXTCTRL_SketchDef: 'Sketch drawing',
  E_SLIDER_Snowflakes_Type: 'Snowflake style',
  E_CHOICE_State_State: 'State to show',
  E_CHECKBOX_Chase_Group_All: 'Group all strands',
  T_SLIDER_In_Transition_Adjust: 'In: adjustment', T_CHECKBOX_In_Transition_Reverse: 'In: reverse', T_SLIDER_In_Transition_Blur: 'In: blur',
  T_SLIDER_Out_Transition_Adjust: 'Out: adjustment', T_CHECKBOX_Out_Transition_Reverse: 'Out: reverse', T_SLIDER_Out_Transition_Blur: 'Out: blur',
  T_CHOICE_LayerMethod: 'Blending', T_SPINCTRL_SuppressEffectUntil: 'Start showing at frame', T_SPINCTRL_FreezeEffectAtFrame: 'Freeze at frame',
  T_CHECKBOX_LayerMorph: 'Morph between layers', T_SLIDER_EffectLayerMix: 'Layer mix', T_CHECKBOX_Canvas: 'Canvas (use layers below)', T_LayersSelected: 'Canvas layers',
  C_SLIDER_SparkleFrequency: 'Sparkles', C_CHECKBOXBRIGHTNESSLEVEL: 'Brightness level', C_COLOURPICKERCTRL_ChromaColour: 'Chroma colour', C_COLOURPICKERCTRL_SparklesColour: 'Sparkles colour',
}
const WORDS: [RegExp, string][] = [
  [/\bBkgrd\b/g, 'Background'], [/\bBkgd\b/g, 'Background'], [/\bCnt\b/g, 'count'], [/\bAdj\b/g, 'adjustment'], [/\bRep\b/g, 'repeats'],
  [/Rev's/g, 'Revolutions'], [/\bColors\b/g, 'Colours'], [/\bColor\b/g, 'Colour'], [/\bcolors\b/g, 'colours'], [/\bcolor\b/g, 'colour'],
  [/\(ms\)/g, ' (ms)'], [/\s{2,}/g, ' '],
]
export function plainLabel(label: string, key?: string): string {
  if (key && BY_KEY[key]) return BY_KEY[key]
  let s = label
  const nm = /^#\s*(.+)$/.exec(s); if (nm) s = 'Number of ' + nm[1].toLowerCase()
  const mh = /^MH(\d)_Settings$/.exec(s); if (mh) s = `Moving head ${mh[1]} settings`
  if (s === 'MHPathDef') s = 'Moving head path'
  const xy = /^([XY][12])([ab])$/.exec(s); if (xy) s = `${xy[1]} ${xy[2] === 'a' ? 'start' : 'end'}`
  const lead = /^[a-z] - (.+)$/i.exec(s); if (lead) s = lead[1]
  s = s.replace(/^Liquid_/, '')
  const num = key && /(Flow|SourceSize)(\d)$/.exec(key); if (num) s = (num[1] === 'Flow' ? 'Flow ' : 'Source size ') + num[2]
  for (const [re, to] of WORDS) s = s.replace(re, to)
  return s.trim().replace(/^./, c => c.toUpperCase())
}
/** Settings whose value should read as words, not numbers. */
export function plainValue(key: string, shown: number, max: number): string | null {
  if (/FreezeEffectAtFrame$/.test(key) && shown >= max) return 'Off'
  if (/SuppressEffectUntil$/.test(key) && shown <= 0) return 'Off'
  return null
}
