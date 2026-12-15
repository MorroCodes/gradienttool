import { SparklesIcon } from 'lucide-react'
import { useState } from 'react'
import { Accordion } from '@/components/ui/accordion'
import { ScrollArea } from '@/components/ui/scroll-area'
import { CanvasPanel } from './CanvasPanel'
import { ColorsPanel } from './ColorsPanel'
import {
  ChromaticPanel,
  DitherPanel,
  FlutedPanel,
  GlitchPanel,
  GlowPanel,
  GrainPanel,
  HalftonePanel,
  VignettePanel,
  Warp2DPanel,
  Warp3DPanel,
} from './EffectPanels'
import { ExportPanel } from './ExportPanel'
import { Section } from './Section'

export function Sidebar() {
  const [open, setOpen] = useState<string[]>(['colors'])
  const reveal = (id: string) => setOpen((o) => (o.includes(id) ? o : [...o, id]))

  return (
    <aside className="flex h-full w-[340px] shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground" data-testid="sidebar">
      <header className="flex items-center gap-2 border-b px-4 py-3">
        <span className="grid size-7 place-items-center rounded-lg bg-linear-to-br from-red-500 via-blue-500 to-yellow-400 text-white">
          <SparklesIcon className="size-4" />
        </span>
        <div className="leading-tight">
          <h1 className="text-sm font-semibold">Gradient Tool</h1>
          <p className="font-mono text-[10px] tracking-tight text-muted-foreground">Glowy gradients, WebGPU powered</p>
        </div>
      </header>

      <ScrollArea className="min-h-0 flex-1">
        <Accordion multiple value={open} onValueChange={setOpen}>
          <Section id="colors" title="Colors">
            <ColorsPanel />
          </Section>
          <Section id="canvas" title="Canvas">
            <CanvasPanel />
          </Section>
          <Section id="warp2d" title="Warp 2D" effect="warp2d" onEnable={() => reveal('warp2d')}>
            <Warp2DPanel />
          </Section>
          <Section id="warp3d" title="Warp 3D" effect="warp3d" onEnable={() => reveal('warp3d')}>
            <Warp3DPanel />
          </Section>
          <Section id="fluted" title="Fluted glass" effect="fluted" onEnable={() => reveal('fluted')}>
            <FlutedPanel />
          </Section>
          <Section id="glitch" title="Glitch" effect="glitch" onEnable={() => reveal('glitch')}>
            <GlitchPanel />
          </Section>
          <Section id="chromatic" title="Chromatic aberration" effect="chromatic" onEnable={() => reveal('chromatic')}>
            <ChromaticPanel />
          </Section>
          <Section id="glow" title="Glow" effect="glow" onEnable={() => reveal('glow')}>
            <GlowPanel />
          </Section>
          <Section id="vignette" title="Vignette" effect="vignette" onEnable={() => reveal('vignette')}>
            <VignettePanel />
          </Section>
          <Section id="halftone" title="Halftone" effect="halftone" onEnable={() => reveal('halftone')}>
            <HalftonePanel />
          </Section>
          <Section id="dither" title="Dithering" effect="dither" onEnable={() => reveal('dither')}>
            <DitherPanel />
          </Section>
          <Section id="grain" title="Grain" effect="grain" onEnable={() => reveal('grain')}>
            <GrainPanel />
          </Section>
        </Accordion>
      </ScrollArea>

      <footer className="border-t bg-sidebar p-4">
        <ExportPanel />
      </footer>
    </aside>
  )
}
