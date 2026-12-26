"use client"

import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { ArrowRight, ChevronDown, Search, ShoppingBag, Store, Tag, UserRound, X } from "lucide-react"
import { type FormEvent, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"

import { createSupabaseBrowserClient } from "@/lib/supabase-browser"
import { forgetCustomerFirstName, loadCustomerFirstName } from "@/lib/customer-profile-name"
import { CustomerSignOut } from "@/components/customer-sign-out"
import { getCartHydrationSnapshot, getServerCartHydrationSnapshot, subscribeToCartHydration, useCartStore } from "@/lib/store"

export function Navbar() {
  const pathname = usePathname()
  const router = useRouter()
  const supabase = useMemo(() => createSupabaseBrowserClient(), [])
  const [isScrolled, setIsScrolled] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const [account, setAccount] = useState<{ phase: "loading" | "signed-in" | "signed-out"; firstName: string | null }>({ phase: "loading", firstName: null })
  const [searchTerm, setSearchTerm] = useState("")
  const searchInputRef = useRef<HTMLInputElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const accountButtonRef = useRef<HTMLButtonElement>(null)
  const identityEpoch = useRef(0)
  const currentUserId = useRef<string | null>(null)
  const totalItems = useCartStore((state) => state.totalItems())
  const hasHydratedCart = useSyncExternalStore(subscribeToCartHydration, getCartHydrationSnapshot, getServerCartHydrationSnapshot)

  useEffect(() => {
    const update = () => setIsScrolled(window.scrollY > 28)
    update()
    window.addEventListener("scroll", update, { passive: true })
    return () => window.removeEventListener("scroll", update)
  }, [])

  useEffect(() => {
    let active = true
    const refreshIdentity = async (forceProfile = false) => {
      const epoch = ++identityEpoch.current
      try {
        const { data: { user }, error } = await supabase.auth.getUser()
        if (!active || epoch !== identityEpoch.current) return
        if (error || !user) { currentUserId.current = null; setAccount({ phase: "signed-out", firstName: null }); return }
        if (currentUserId.current !== user.id) setAccount({ phase: "loading", firstName: null })
        currentUserId.current = user.id
        const firstName = await loadCustomerFirstName(supabase, user.id, forceProfile)
        if (!active || epoch !== identityEpoch.current) return
        setAccount({ phase: "signed-in", firstName })
      } catch {
        if (active && epoch === identityEpoch.current) setAccount((previous) => currentUserId.current ? previous.phase === "signed-in" ? previous : { phase: "signed-in", firstName: null } : { phase: "signed-out", firstName: null })
      }
    }
    void refreshIdentity()
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        ++identityEpoch.current
        if (currentUserId.current) forgetCustomerFirstName(currentUserId.current)
        currentUserId.current = null
        setAccount({ phase: "signed-out", firstName: null })
        setAccountOpen(false)
      } else if (event === "SIGNED_IN" || event === "USER_UPDATED") {
        if (event === "SIGNED_IN" && session?.user.id === currentUserId.current) return
        if (session?.user.id !== currentUserId.current) {
          currentUserId.current = null
          setAccount({ phase: "loading", firstName: null })
        }
        window.setTimeout(() => { if (active) void refreshIdentity(event === "USER_UPDATED") }, 0)
      }
    })
    const onProfileUpdate = () => { void refreshIdentity(true) }
    window.addEventListener("marketa:profile-updated", onProfileUpdate)
    return () => { active = false; subscription.unsubscribe(); window.removeEventListener("marketa:profile-updated", onProfileUpdate) }
  }, [supabase])

  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus()
  }, [searchOpen])

  useEffect(() => {
    const closeOutside = (event: MouseEvent) => {
      if ((event.target as Element).closest?.("[data-slot='dialog-content']")) return
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setAccountOpen(false)
    }
    const closeEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setAccountOpen(false); setSearchOpen(false); accountButtonRef.current?.focus() }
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
          <button ref={accountButtonRef} type="button" className="muse-account-button" aria-label={account.phase === "signed-in" && account.firstName ? `Account menu, Hi, ${account.firstName}` : "Account menu"} aria-expanded={accountOpen} aria-controls="muse-account-menu" onClick={() => setAccountOpen((value) => !value)}>
            <UserRound size={21} /><span className="muse-account-greeting">{account.phase === "loading" ? <span className="muse-account-greeting-loading" role="status" aria-label="Loading account" /> : account.phase === "signed-in" && account.firstName ? `Hi, ${account.firstName}` : "My account"}</span><ChevronDown size={15} aria-hidden="true" />
          </button>
          {accountOpen && <div id="muse-account-menu" className="muse-account-menu">
            {account.phase === "signed-in" ? <><Link href="/account" onClick={() => setAccountOpen(false)}>Your account<ArrowRight size={16} /></Link><CustomerSignOut className="muse-account-signout" /></> : account.phase === "signed-out" ? <><Link className="muse-account-primary" href="/account/login" onClick={() => setAccountOpen(false)}>Sign in<ArrowRight size={16} /></Link><Link href="/account/register" onClick={() => setAccountOpen(false)}>Create account<ArrowRight size={16} /></Link></> : <span className="muse-account-loading" role="status">Checking account...</span>}
          </div>}
        </div>
        <Link href="/cart" className="muse-nav-icon muse-basket-button" aria-label="View basket" aria-current={pathname === "/cart" ? "page" : undefined}><ShoppingBag size={21} />{hasHydratedCart && totalItems > 0 && <span>{totalItems}</span>}</Link>
      </div>
    </header>
  )
}
