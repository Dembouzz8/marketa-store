"use client"

import { Filter } from "lucide-react"
import Link from "next/link"
import { useState } from "react"

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"

export function CatalogueMobileFilters({ children, count }: { children: React.ReactNode; count: number }) {
  const [open, setOpen] = useState(false)
  const [storefrontClasses, setStorefrontClasses] = useState("muse-storefront")
  return (
    <Sheet open={open} onOpenChange={(nextOpen) => {
      if (nextOpen) setStorefrontClasses(document.querySelector(".muse-storefront")?.className ?? "muse-storefront")
      setOpen(nextOpen)
    }}>
      <SheetTrigger className="rd-mobile-filter-trigger">
        <Filter className="size-4" /> Filters {count > 0 && <span>{count}</span>}
      </SheetTrigger>
      <SheetContent side="bottom" className={`${storefrontClasses} muse-rd2 rd-filter-sheet h-[88dvh] max-h-[88dvh] gap-0 overflow-hidden rounded-t-[26px] bg-white p-0`} showCloseButton>
        <SheetHeader className="shrink-0 border-b border-zinc-200 px-5 py-4">
          <SheetTitle>Filters</SheetTitle>
          <SheetDescription className="sr-only">Refine the catalogue, then apply your choices.</SheetDescription>
        </SheetHeader>
        <form action="/products" className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 [-webkit-overflow-scrolling:touch]">
            {children}
          </div>
          <div className="grid shrink-0 grid-cols-2 gap-3 border-t border-zinc-200 bg-white px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4">
            <Link href="/products" className="flex min-h-12 items-center justify-center rounded-lg border border-zinc-200 text-sm font-semibold text-zinc-700">Clear all</Link>
            <button className="rd-primary">Show products</button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  )
}
