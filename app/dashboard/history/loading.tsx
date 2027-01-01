import { Skeleton } from "@/components/ui/skeleton";

export default function LoadingHistory() {
  return <div role="status" className="mx-auto max-w-4xl space-y-4">
    <span className="sr-only">Loading scan history</span>
    <Skeleton className="h-10 w-48" />
    <Skeleton className="h-72 w-full rounded-2xl" />
  </div>;
}