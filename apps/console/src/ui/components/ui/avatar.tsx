"use client"

import { Avatar as AvatarPrimitive } from "@base-ui/react/avatar"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const avatarVariants = cva(
  "group/avatar relative flex size-8 shrink-0 select-none after:absolute after:inset-0 after:border after:border-border after:mix-blend-darken data-[size=lg]:size-10 data-[size=sm]:size-6 dark:after:mix-blend-lighten",
  {
    variants: {
      shape: {
        default: "rounded-full after:rounded-full",
        square: "rounded-md after:rounded-md",
      },
    },
    defaultVariants: {
      shape: "default",
    },
  }
)

function Avatar({
  className,
  size = "default",
  shape = "default",
  ...props
}: AvatarPrimitive.Root.Props &
  VariantProps<typeof avatarVariants> & {
    size?: "default" | "sm" | "lg"
  }) {
  return (
    <AvatarPrimitive.Root
      data-slot="avatar"
      data-size={size}
      data-shape={shape}
      className={cn(avatarVariants({ shape }), className)}
      {...props}
    />
  )
}

const avatarFallbackVariants = cva(
  "flex size-full items-center justify-center rounded-full text-sm group-data-[shape=square]/avatar:rounded-md group-data-[size=sm]/avatar:text-xs",
  {
    variants: {
      variant: {
        default: "bg-muted text-muted-foreground",
        accent: "bg-brand-accent text-on-vibrant",
        user: "bg-brand-user text-on-vibrant-light",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function AvatarFallback({
  className,
  variant = "default",
  ...props
}: AvatarPrimitive.Fallback.Props &
  VariantProps<typeof avatarFallbackVariants>) {
  return (
    <AvatarPrimitive.Fallback
      data-slot="avatar-fallback"
      data-variant={variant}
      className={cn(avatarFallbackVariants({ variant }), className)}
      {...props}
    />
  )
}

export {
  Avatar,
  AvatarFallback,
}
