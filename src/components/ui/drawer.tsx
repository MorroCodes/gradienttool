import { Drawer as DrawerPrimitive } from '@base-ui/react/drawer'
import { cn } from 'cn'

function Drawer({ swipeDirection = 'right', ...props }: DrawerPrimitive.Root.Props) {
  return <DrawerPrimitive.Root data-slot="drawer" swipeDirection={swipeDirection} {...props} />
}

/**
 * A panel that slides in from the right edge. It is capped at 75% of the screen so a strip of the
 * page (the gradient) stays visible, and the scrim is light.
 */
function DrawerContent({ className, children, ...props }: DrawerPrimitive.Popup.Props) {
  return (
    <DrawerPrimitive.Portal>
      <DrawerPrimitive.Backdrop className="fixed inset-0 z-50 bg-black/25 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
      <DrawerPrimitive.Viewport className="fixed inset-0 z-50">
        <DrawerPrimitive.Popup
          data-slot="drawer-content"
          className={cn(
            'absolute inset-y-0 right-0 flex w-[min(75vw,340px)] flex-col border-l bg-sidebar pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] text-sidebar-foreground shadow-2xl outline-none',
            'transform-[translateX(var(--drawer-swipe-movement-x,0px))] transition-[translate] duration-250 ease-out data-ending-style:translate-x-full data-starting-style:translate-x-full data-swiping:transition-none motion-reduce:transition-none',
            className,
          )}
          {...props}
        >
          {children}
        </DrawerPrimitive.Popup>
      </DrawerPrimitive.Viewport>
    </DrawerPrimitive.Portal>
  )
}

function DrawerTitle({ className, ...props }: DrawerPrimitive.Title.Props) {
  return <DrawerPrimitive.Title data-slot="drawer-title" className={cn('text-sm font-semibold', className)} {...props} />
}

function DrawerClose(props: DrawerPrimitive.Close.Props) {
  return <DrawerPrimitive.Close data-slot="drawer-close" {...props} />
}

export { Drawer, DrawerClose, DrawerContent, DrawerTitle }
