import { MuseAwning } from "@/components/muse-awning"
import ProductSkeleton from "@/components/product-skeleton"
import { Skeleton } from "@/components/ui/skeleton"

export default function ProductsLoading() {
  return <main className="muse-rd5-loading min-h-screen bg-white py-10 sm:py-14" aria-busy="true" aria-label="Loading products">
    <div className="muse-wrap"><MuseAwning /><Skeleton className="rd5-loading-block rd5-loading-title" />
      <Skeleton className="rd5-loading-block mt-7 h-14 w-full max-w-2xl rounded-full" />
      <div className="rd5-loading-rule mt-10 grid gap-8 pt-8 lg:grid-cols-[260px_minmax(0,1fr)]">
        <Skeleton className="rd5-loading-block hidden h-96 rounded-2xl lg:block" /><ProductSkeleton />
      </div>
    </div>
  </main>
}
