export interface SequenceInfo { durationMs: number; frameMs: number; frames: number; channels: number; mediaFile: string }
export interface PreviewNodes {
  count: number
  positions: Float32Array            // x,y per node, y up
  channels: Uint32Array              // 0-based first channel per node
  channelsPerNode: Uint8Array
  rgbOffsets?: Uint8Array            // 3 per node: channel offsets of r,g,b
  modelIndex: Uint16Array | Uint32Array
  models: string[]
  bounds: { minX: number; minY: number; maxX: number; maxY: number }
  placeholder: boolean
}
export interface TimelineEffect { name: string; startMs: number; endMs: number }
export interface TimelineElement { name: string; type: string; layers: TimelineEffect[][] }
export interface SequenceFile { name: string; path: string }
export interface LoadedShow { dir: string; name: string; models: string[]; sequences: SequenceFile[] }
export interface OpenResult { info: SequenceInfo; hasAudio: boolean; elements: TimelineElement[] | null; capabilities: Capabilities; previews: string[] | null; preview: string }
export interface Capabilities { renderAsync: boolean; previewNodes: boolean; sequenceElements: boolean; previews: boolean }
export type RenderState = { phase: 'idle' | 'rendering' | 'done' | 'error'; message?: string }

export interface XlApi {
  startupArgs(): Promise<{ show?: string; sequence?: string }>
  chooseShowFolder(): Promise<string | null>
  loadShow(dir: string): Promise<LoadedShow>
  openSequence(path: string): Promise<OpenResult>
  render(): Promise<boolean>
  getPreviewNodes(name?: string): Promise<PreviewNodes | null>
  setPreviewChoice(name: string): Promise<void>
  getFrames(start: number, count: number): Promise<Uint8Array>
  onRenderState(cb: (s: RenderState) => void): () => void
  audioUrl: string
}
