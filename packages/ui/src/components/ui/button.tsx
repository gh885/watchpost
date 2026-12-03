import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap outline-none select-none aria-invalid:border-destructive disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "[--btn-surface:var(--scraps-interactive-chonky-embossed-accent-background)] [--btn-chonk:var(--scraps-interactive-chonky-embossed-accent-chonk)] text-[var(--scraps-interactive-chonky-embossed-accent-content)]",
        secondary:
          "[--btn-surface:var(--scraps-interactive-chonky-embossed-neutral-background)] [--btn-chonk:var(--scraps-interactive-chonky-embossed-neutral-chonk)] text-[var(--scraps-interactive-chonky-embossed-neutral-content-primary)]",
        outline:
          "[--btn-surface:var(--scraps-interactive-chonky-embossed-neutral-background)] [--btn-chonk:var(--scraps-interactive-chonky-embossed-neutral-chonk)] text-[var(--scraps-interactive-chonky-embossed-neutral-content-primary)]",
        ghost:
          "text-[var(--scraps-content-secondary)] hover:text-[var(--scraps-content-primary)] aria-expanded:text-[var(--scraps-content-primary)]",
        destructive:
          "[--btn-surface:var(--scraps-interactive-chonky-embossed-danger-background)] [--btn-chonk:var(--scraps-interactive-chonky-embossed-danger-chonk)] text-[var(--scraps-interactive-chonky-embossed-danger-content)]",
        link: "px-0 text-[var(--scraps-interactive-link-accent-rest)] underline-offset-2 hover:underline",
      },
      size: {
        default: "h-8 gap-1.5 rounded-md px-3 [--btn-lift:2px]",
        xs: "h-6 gap-1 rounded-xs px-1.5 text-xs [--btn-lift:0px]",
        sm: "h-7 gap-1 rounded-sm px-2 text-xs [--btn-lift:1px]",
        lg: "h-9 gap-2 rounded-lg px-4 [--btn-lift:2px]",
        icon: "size-8 rounded-md [--btn-lift:2px]",
        "icon-xs": "size-6 rounded-xs [--btn-lift:0px]",
        "icon-sm": "size-7 rounded-sm [--btn-lift:1px]",
        "icon-lg": "size-9 rounded-lg [--btn-lift:2px]",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
