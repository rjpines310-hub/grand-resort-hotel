import { cn } from "@/utils/cn";

function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("animate-pulse rounded-lg bg-hotel-warmGray/20", className)}
      {...props}
    />
  );
}

export { Skeleton };