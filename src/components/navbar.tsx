"use client"

import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { ArrowRight, Search, ShoppingBag, Store, Tag, UserRound, X } from "lucide-react"
import { type FormEvent, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"

import { createSupabaseBrowserClient } from "@/lib/supabase-browser"
import { getCartHydrationSnapshot, getServerCartHydrationSnapshot, subscribeToCartHydration, useCartVisibilityStore, useCartStore } from "@/lib/store"

const secondaryLinks = [
  { href: "/products", label: "Products" },
  { href: "/#shop", label: "Today's market" },
  { href: "/vendors", label: "The vendors" },
  { href: "/#how", label: "How it works" },
  { href: "/sell-with-us", label: "Sell on Marketa" },
  { href: "/about", label: "About Marketa" },
]

export function Navbar() {
  const pathname = usePathname()
  const router = useRouter()
  const supabase = useMemo(() => createSupabaseBrowserClient(), [])
  const [isScrolled, setIsScrolled] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const [signedIn, setSignedIn] = useState(false)
  const [searchTerm, setSearchTerm] = useState("")
  const searchInputRef = useRef<HTMLInputElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const totalItems = useCartStore((state) => state.totalItems())
  const setCartOpen = useCartVisibilityStore((state) => state.setCartOpen)
  const hasHydratedCart = useSyncExternalStore(subscribeToCartHydration, getCartHydrationSnapshot, getServerCartHydrationSnapshot)

  useEffect(() => {
    const update = () => setIsScrolled(window.scrollY > 28)
    update()
    window.addEventListener("scroll", update, { passive: true })
    return () => window.removeEventListener("scroll", update)
  }, [])

  useEffect(() => {
    let active = true
    void supabase.auth.getUser().then(({ data }) => {
      if (active) setSignedIn(Boolean(data.user))
    }).catch(() => {
      if (active) setSignedIn(false)
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setSignedIn(Boolean(session?.user))
    })
    return () => { active = false; subscription.unsubscribe() }
  }, [supabase])

  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus()
  }, [searchOpen])

  useEffect(() => {
    const closeOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setAccountOpen(false)
    }
    const closeEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setAccountOpen(false); setSearchOpen(false) }
    }
    document.addEventListener("pointerdown", closeOutside)
    document.addEventListener("keydown", closeEscape)
    return () => { document.removeEventListener("pointerdown", closeOutside); document.removeEventListener("keydown", closeEscape) }
  }, [])

  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const query = searchTerm.trim()
    if (!query) return
    setSearchOpen(false)
    router.push(`/products?q=${encodeURIComponent(query)}`)
  }

  return (
    <header className={`muse-header ${isScrolled || pathname !== "/" ? "muse-header-solid" : ""}`}>
      <div className="muse-wrap muse-nav-row">
        <Link href="/" className="muse-wordmark" aria-label="Marketa home">marketa<i>.</i><small>One basket, every market</small></Link>
        <form id="muse-header-search" className={`muse-nav-search ${searchOpen ? "muse-nav-search-open" : ""}`} role="search" onSubmit={submitSearch}>
          <input ref={searchInputRef} type="search" value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} placeholder="Search phones, ankara, earbuds…" aria-label="Search products" autoComplete="off" />
          <button className="muse-search-submit" type="submit" aria-label="Search" disabled={!searchTerm.trim()}><Search size={19} /></button>
        </form>
        <nav className="muse-nav-primary" aria-label="Main navigation">
          <Link href="/products"><Store size={18} /> Products</Link>
          <Link href="/sell-with-us"><Tag size={18} /> Sell</Link>
        </nav>
        <button type="button" className="muse-nav-icon muse-mobile-search" aria-label={searchOpen ? "Close search" : "Open search"} aria-expanded={searchOpen} aria-controls="muse-header-search" onClick={() => setSearchOpen((value) => !value)}>{searchOpen ? <X size={20} /> : <Search size={20} />}</button>
        <div className="muse-account-wrap" ref={menuRef}>
          <button type="button" className="muse-account-button" aria-label="Account menu" aria-expanded={accountOpen} aria-controls="muse-account-menu" onClick={() => setAccountOpen((value) => !value)}>
            <UserRound size={21} /><span><small>{signedIn ? "Hello, account" : "Hello, sign in"}</small>Account</span>
          </button>
          {accountOpen && <div id="muse-account-menu" className="muse-account-menu">
            <div className="muse-account-menu-head"><b>Your Marketa account</b><small>{signedIn ? "Orders and checkout in one place." : "Sign in for orders and checkout."}</small></div>
            {(signedIn ? [
              { href: "/account", label: "Your account" }, { href: "/account/orders", label: "Your orders" },
              { href: "/account/profile", label: "Profile" }, { href: "/account/addresses", label: "Saved addresses" },
            ] : [
              { href: "/account/login", label: "Sign in" }, { href: "/account/register", label: "Create account" },
            ]).map((item) => <Link key={item.href} href={item.href} onClick={() => setAccountOpen(false)}>{item.label}<ArrowRight size={16} /></Link>)}
            <div className="muse-account-menu-divider" />
            {secondaryLinks.map((item) => <Link key={item.label} href={item.href} onClick={() => setAccountOpen(false)}>{item.label}<ArrowRight size={16} /></Link>)}
            <Link href="/vendor/login" onClick={() => setAccountOpen(false)}>Vendor login<ArrowRight size={16} /></Link>
          </div>}
        </div>
        <button type="button" className="muse-nav-icon muse-basket-button" aria-label="Open basket" onClick={() => setCartOpen(true)}><ShoppingBag size={21} />{hasHydratedCart && totalItems > 0 && <span>{totalItems}</span>}</button>
      </div>
    </header>
  )
}
