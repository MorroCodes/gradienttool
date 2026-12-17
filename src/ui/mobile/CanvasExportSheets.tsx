import { AnimationPanel } from '../AnimationPanel'
import { CanvasPanel } from '../CanvasPanel'
import { ExportPanel } from '../ExportPanel'
import { SheetTitle } from './panes'

export function CanvasSheet() {
  return (
    <div className="pb-6">
      <SheetTitle title="Canvas" hint="Size, background, colour blending and the length of the animation." />
      <div className="px-4 pt-1" data-testid="canvas-panel">
        <CanvasPanel />
      </div>
      <div className="px-4 pt-5" data-testid="animation-panel">
        <h3 className="mb-3 text-sm font-semibold">Animation</h3>
        <AnimationPanel />
      </div>
    </div>
  )
}

export function ExportSheet() {
  return (
    <div className="pb-6">
      <SheetTitle title="Export" hint="Download an image, or the animation as a video or GIF." />
      <div className="px-4 pt-1" data-testid="export-sidebar">
        <ExportPanel />
      </div>
    </div>
  )
}
