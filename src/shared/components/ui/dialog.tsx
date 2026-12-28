import { forwardRef } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { isDateTimePopoverTarget } from '@/shared/components/form/dateTime';
import { cn } from '@/shared/utils/cn';

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

export const DialogContent = forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>
>(({ className, children, onPointerDownOutside, onInteractOutside, onFocusOutside, ...props }, ref) => (
  <DialogPrimitive.Portal>
    <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm" />
    <div className="pointer-events-none fixed inset-0 z-50 flex justify-center overflow-y-auto p-4 sm:p-6">
    <DialogPrimitive.Content
      ref={ref}
      onPointerDownOutside={(event) => {
        if (isDateTimePopoverTarget(event.target)) event.preventDefault();
        onPointerDownOutside?.(event);
      }}
      onInteractOutside={(event) => {
        if (isDateTimePopoverTarget(event.target)) event.preventDefault();
        onInteractOutside?.(event);
      }}
      onFocusOutside={(event) => {
        if (isDateTimePopoverTarget(event.target)) event.preventDefault();
        onFocusOutside?.(event);
      }}
      className={cn(
        // Centered without `transform`. The wrapper is pointer-events-none, so the
        // card must opt back in or the form cannot be clicked.
        // Stay inside the viewport. A long form scrolls in the card
        // instead of dropping the actions below the screen.
        'pointer-events-auto relative z-50 m-auto h-fit w-full max-h-[calc(100dvh-2rem)] max-w-lg overflow-y-auto',
        'rounded-md border border-border bg-card p-5 shadow-2xl shadow-black/40 sm:max-h-[calc(100dvh-3rem)]',
        className,
      )}
      {...props}
    >
      {children}
      <DialogPrimitive.Close className="tap absolute right-4 top-4 z-20 opacity-70 hover:opacity-100">
        <X className="h-4 w-4" />
      </DialogPrimitive.Close>
    </DialogPrimitive.Content>
    </div>
  </DialogPrimitive.Portal>
));
DialogContent.displayName = DialogPrimitive.Content.displayName;

export function DialogHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex flex-col space-y-2 text-center', className)} {...props} />;
}

export const DialogTitle = forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title ref={ref} className={cn('text-lg font-semibold', className)} {...props} />
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;

export const DialogDescription = forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn('text-sm text-muted-foreground', className)}
    {...props}
  />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;
