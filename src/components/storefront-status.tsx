"use client"

import Link from "next/link"
import { ArrowRight, PackageX, RefreshCw, Store, TriangleAlert } from "lucide-react"

import { MuseAwning } from "@/components/muse-awning"

type StatusIcon = "error" | "product" | "vendor"

export function StorefrontStatus({
  title, description, icon, reset, href, linkLabel,
}: {
  title: string
  description: string
  icon: StatusIcon
  reset?: () => void
  href?: string
  linkLabel?: string
}) {
  const Icon = icon === "product" ? PackageX : icon === "vendor" ? Store : TriangleAlert

  return <main className="muse-public-status"><div className="muse-public-status-inner">
    <MuseAwning />
    <span className="muse-public-status-icon"><Icon size={30} strokeWidth={1.8} aria-hidden="true" /></span>
    <h1>{title}</h1><p>{description}</p>
    <div className="muse-public-status-actions">
      {reset && <button type="button" onClick={reset}><RefreshCw size={16} aria-hidden="true" />Try again</button>}
      {href && linkLabel && <Link href={href} className={reset ? "muse-public-secondary" : undefined}>{linkLabel}<ArrowRight size={16} aria-hidden="true" /></Link>}
    </div>
  </div></main>
}
