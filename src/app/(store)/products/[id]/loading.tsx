import { Skeleton } from "@/components/ui/skeleton"
import { MuseAwning } from "@/components/muse-awning"

export default function ProductDetailLoading() {
  return (
    <main className="muse-rd5-loading bg-white py-8 sm:py-12 lg:py-16" aria-busy="true" aria-label="Loading product">
      <div className="muse-wrap">
        <MuseAwning /><Skeleton className="rd5-loading-block mb-7 h-11 w-36 rounded-full" />
        <div className="grid gap-8 lg:grid-cols-2 lg:gap-12">
          <div className="space-y-4">
            <Skeleton className="h-[clamp(20rem,75vw,40rem)] w-full rounded-xl lg:h-[min(70vh,40rem)]" />
            <div className="flex gap-3"><Skeleton className="size-20 rounded-lg" /><Skeleton className="size-20 rounded-lg" /></div>
          </div>
          <div className="space-y-5">
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-40" />
            <Skeleton className="h-px w-full" />
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-12 w-40" />
            <Skeleton className="h-14 w-full rounded-xl" />
          </div>
        </div>
      </div>
    </main>
  )
}
