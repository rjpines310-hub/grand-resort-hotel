import * as React from "react";
import { cn } from "@/utils/cn";

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "default" | "secondary" | "destructive" | "outline" | "success" | "warning" | "info";
}

const Badge = React.forwardRef<HTMLDivElement, BadgeProps>(
  ({ className, variant = "default", ...props }, ref) => {
    return (
      <div
        ref={ref}
        className={cn(
          "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
          {
            "border-transparent bg-hotel-forest text-white hover:bg-hotel-forest/80": variant === "default",
            "border-transparent bg-hotel-gold text-hotel-navy hover:bg-hotel-gold/80": variant === "secondary",
            "border-transparent bg-destructive text-white hover:bg-destructive/80": variant === "destructive",
            "border-hotel-warmGray/30 bg-transparent hover:bg-hotel-sand/50": variant === "outline",
            "border-transparent bg-green-600 text-white hover:bg-green-600/80": variant === "success",
            "border-transparent bg-yellow-600 text-white hover:bg-yellow-600/80": variant === "warning",
            "border-transparent bg-blue-600 text-white hover:bg-blue-600/80": variant === "info",
          },
          className
        )}
        {...props}
      />
    );
  }
);
Badge.displayName = "Badge";

export { Badge };