import { ScrollArea as ScrollAreaPrimitive } from "@base-ui/react/scroll-area"
import { cn } from "cn"

type ViewportProps = Omit<ScrollAreaPrimitive.Viewport.Props, "className"> & {
  className?: string
  [attr: `data-${string}`]: string
}

/**
 * `viewportProps` go to the element that actually scrolls (a ref, a test id, an aria-label,
 * extra classes); `horizontal` adds a horizontal bar next to the vertical one. Children sit in
 * `Content` because that is what lets the bars follow content that grows or shrinks (Base UI only
 * watches the viewport's own size otherwise); `contentClassName` styles that wrapper. `prominent`
 * gives the bars a visible track, a brighter thumb and a little more thickness, for places where the
 * default faint bar gets lost (the timeline's horizontal bar).
 */
function ScrollArea({
  className,
  children,
  horizontal = false,
  viewportProps,
  contentClassName,
  prominent = false,
  ...props
}: ScrollAreaPrimitive.Root.Props & {
  horizontal?: boolean
  viewportProps?: ViewportProps
  contentClassName?: string
  prominent?: boolean
}) {
  return (
    <ScrollAreaPrimitive.Root
      data-slot="scroll-area"
      className={cn("relative", className)}
      {...props}
    >
      <ScrollAreaPrimitive.Viewport
        data-slot="scroll-area-viewport"
        {...viewportProps}
        className={cn(
          "size-full rounded-[inherit] transition-[color,box-shadow] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1",
          viewportProps?.className
        )}
      >
        <ScrollAreaPrimitive.Content className={contentClassName}>
          {children}
        </ScrollAreaPrimitive.Content>
      </ScrollAreaPrimitive.Viewport>
      <ScrollBar prominent={prominent} />
      {horizontal && <ScrollBar orientation="horizontal" prominent={prominent} />}
      <ScrollAreaPrimitive.Corner />
    </ScrollAreaPrimitive.Root>
  )
}

function ScrollBar({
  className,
  orientation = "vertical",
  prominent = false,
  ...props
}: ScrollAreaPrimitive.Scrollbar.Props & { prominent?: boolean }) {
  return (
    <ScrollAreaPrimitive.Scrollbar
      data-slot="scroll-area-scrollbar"
      data-orientation={orientation}
      orientation={orientation}
      className={cn(
        "group/scrollbar flex touch-none p-px transition-colors select-none data-horizontal:h-2.5 data-horizontal:flex-col data-horizontal:border-t data-horizontal:border-t-transparent data-vertical:h-full data-vertical:w-2.5 data-vertical:border-l data-vertical:border-l-transparent",
        prominent &&
          "bg-foreground/5 data-horizontal:h-3 data-horizontal:border-t-border data-vertical:w-3 data-vertical:border-l-border",
        className
      )}
      {...props}
    >
      <ScrollAreaPrimitive.Thumb
        data-slot="scroll-area-thumb"
        className={cn(
          "relative flex-1 rounded-full bg-border",
          prominent &&
            "bg-muted-foreground/50 transition-colors group-hover/scrollbar:bg-muted-foreground/75 active:bg-muted-foreground"
        )}
      />
    </ScrollAreaPrimitive.Scrollbar>
  )
}

export { ScrollArea, ScrollBar }
