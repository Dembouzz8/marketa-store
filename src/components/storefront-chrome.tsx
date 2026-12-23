"use client"

import { usePathname } from "next/navigation"

const fullScreenAuthRoutes = new Set([
  "/account/login", "/account/register", "/account/password/forgot",
  "/account/password/reset", "/account/auth/recovery/confirm",
])

export function StorefrontChrome({ navbar, footer, children }: {
  navbar: React.ReactNode; footer: React.ReactNode; children: React.ReactNode
}) {
  const isAuth = fullScreenAuthRoutes.has(usePathname())
  return <>{!isAuth && navbar}{children}{!isAuth && footer}</>
}
