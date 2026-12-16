import { CanvasPanel } from '../CanvasPanel'
import { ExportPanel } from '../ExportPanel'
import { SheetTitle } from './panes'

export function CanvasSheet() {
  return (
    <div className="pb-6">
      <SheetTitle title="Canvas" hint="Size, background and colour blending." />
      <div className="px-4 pt-1" data-testid="canvas-panel">
        <CanvasPanel />
      </div>
    </div>
  )
}

export function ExportSheet() {
  return (
    <div className="pb-6">
      <SheetTitle title="Export" hint="Download the image at full resolution." />
      <div className="px-4 pt-1" data-testid="export-sidebar">
        <ExportPanel />
      </div>
    </div>
  )
}
