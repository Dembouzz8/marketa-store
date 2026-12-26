import Link from "next/link"
import Image from "next/image"
import { ArrowRight, BadgeCheck, Clock3, MapPin, Package, ShoppingBag, UserRound } from "lucide-react"
import { redirect } from "next/navigation"
import { CustomerAccountShell } from "@/components/customer-account-shell"
import { MuseAwning } from "@/components/muse-awning"
import { customerFirstName } from "@/lib/customer-name"
import { getCustomerOrderHistory, type CustomerOrder } from "@/lib/order-data-server"
import { formatNairaFromKobo, resolveStoredOrderTotalKobo } from "@/lib/order-item-snapshot"
import { createSupabaseServerClient } from "@/lib/supabase-server"

const dateFormatter = new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Lagos" })

function RecentOrderCard({ order, previews }: { order: CustomerOrder; previews: Map<string, { name: string; images: string[] | null }> }) {
  return <article className="rd41-recent-order" key={order.id}><div><b>Order {order.id.slice(0, 8).toUpperCase()}</b><p>{order.created_at ? dateFormatter.format(new Date(order.created_at)) : "Date unavailable"} · {order.order_items.reduce((total, item) => total + item.quantity, 0)} items</p><div className="rd41-thumbs" aria-hidden="true">{order.order_items.slice(0, 4).map((item) => { const product = item.product_id ? previews.get(item.product_id) : null; const image = product?.images?.[0]; return image ? <Image key={item.id} src={image} alt="" width={44} height={44} /> : <span key={item.id}><Package size={19} /></span> })}</div></div><div><span className="rd41-status" data-status={order.status.toLowerCase()}>{order.status}</span><b>{formatNairaFromKobo(resolveStoredOrderTotalKobo(order)) ?? "Total unavailable"}</b></div></article>
}

async function allCustomerOrders(): Promise<CustomerOrder[] | null> {
  const first = await getCustomerOrderHistory({ page: 1, pageSize: 100 })
  if (!first.ok) return null
  const orders = [...first.data.orders]
  const pages = Math.ceil(first.data.totalOrders / 100)
  for (let page = 2; page <= pages; page++) {
    const result = await getCustomerOrderHistory({ page, pageSize: 100 })
    if (!result.ok) return null
    orders.push(...result.data.orders)
  }
  return orders
}

export default async function CustomerAccountPage() {
  const supabase = await createSupabaseServerClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) redirect("/account/login?next=%2Faccount")
  const [profileResult, addressResult, orders] = await Promise.all([
    supabase.from("customer_profiles").select("full_name, phone").eq("user_id", user.id).maybeSingle(),
    supabase.from("customer_addresses").select("id, label, address, city, state, is_default").eq("user_id", user.id).order("is_default", { ascending: false }).order("created_at", { ascending: false }),
    allCustomerOrders(),
  ])
  const fullName = profileResult.data?.full_name?.trim() || "Marketa customer"
  const firstName = customerFirstName(profileResult.data?.full_name)
  const addresses = addressResult.error ? null : addressResult.data ?? []
  const defaultAddress = addresses?.find((address) => address.is_default)
  const recentOrders = orders?.slice(0, 3) ?? []
  const recentProductIds = [...new Set(recentOrders.flatMap((order) => order.order_items.map((item) => item.product_id).filter((id): id is string => Boolean(id))))]
  const recentPreviews = new Map<string, { name: string; images: string[] | null }>()
  if (recentProductIds.length) {
    const { data: products } = await supabase.from("products").select("id, name, images").in("id", recentProductIds).eq("is_active", true)
    for (const product of products ?? []) recentPreviews.set(product.id, { name: product.name, images: product.images })
  }
  const profileComplete = Boolean(profileResult.data?.full_name?.trim() && profileResult.data?.phone?.trim())

  return <CustomerAccountShell current="overview">
    <header className="rd41-page-head"><MuseAwning /><h1>{firstName ? <>Hello, <em>{firstName}.</em></> : "Your account"}</h1><p>You are signed in as {user.email}. Your orders, saved addresses and profile live here, ready for your next trip to the market.</p></header>
    <div className="rd41-stats">
      <Link href="/account/orders" className="rd41-stat"><span className="rd41-stat-icon"><Package size={21} /></span><b>{orders ? orders.length : "—"}</b><span>Orders placed</span></Link>
      <Link href="/account/orders?status=pending" className="rd41-stat rd41-stat-amber"><span className="rd41-stat-icon"><Clock3 size={21} /></span><b>{orders ? orders.filter((order) => order.status.toLowerCase() === "pending").length : "—"}</b><span>Pending payment</span></Link>
      <Link href="/account/addresses" className="rd41-stat"><span className="rd41-stat-icon"><MapPin size={21} /></span><b>{addresses ? addresses.length : "—"}</b><span>Saved addresses</span></Link>
    </div>
    {(!orders || !addresses || profileResult.error) && <p className="rd41-data-error" role="alert">Some account details are unavailable right now. Try refreshing this page.</p>}
    <div className="rd41-profile-note"><span className="rd41-note-icon">{profileComplete ? <BadgeCheck size={21} /> : <UserRound size={21} />}</span><div><b>{profileComplete ? "Your profile is complete" : "Finish your profile"}</b><p>{profileComplete ? <>Your contact details are ready for checkout. <Link href="/account/profile">Review your profile</Link></> : <>Add your full name and phone number before checkout. <Link href="/account/profile">Complete your profile</Link></>}</p></div></div>
    <div className="rd41-section-head"><h2>Recent orders</h2><Link href="/account/orders">All orders <ArrowRight size={17} /></Link></div>
    {recentOrders.length ? <div className="rd41-recent-orders">{recentOrders.map((order) => <RecentOrderCard order={order} previews={recentPreviews} key={order.id} />)}</div> : <div className="rd41-empty"><MuseAwning /><h3>No orders yet</h3><p>Fill your basket from any vendor, check out once, and your order will show up here with its status.</p><Link href="/products" className="rd41-primary-button">Browse the market</Link></div>}
    <div className="rd41-section-head"><h2>Default delivery address</h2><Link href="/account/addresses">Manage addresses <ArrowRight size={17} /></Link></div>
    <div className="rd41-address-preview"><span className="rd41-stat-icon"><MapPin size={21} /></span><div>{defaultAddress ? <><b>{defaultAddress.label}</b><span className="rd41-default-pill">Default</span><p>{fullName}<br />{defaultAddress.address}<br />{defaultAddress.city}, {defaultAddress.state}</p></> : <><b>No saved address yet</b><p>Add one and checkout gets quicker, with your address ready before you pay.</p></>}</div></div>
    <div className="rd41-section-head"><h2>Your account</h2></div>
    <div className="rd41-shortcuts">{[["/account/profile", "Profile", "Update your name and phone number.", UserRound], ["/account/orders", "Order history", "Review your previous orders and totals.", Package], ["/account/addresses", "Saved addresses", "Manage your delivery addresses for checkout.", MapPin], ["/products", "Continue shopping", "Back to the market, without entering a single bus.", ShoppingBag]].map(([href, label, description, Icon]) => { const IconComponent = Icon as typeof UserRound; return <Link className="rd41-shortcut" href={href as string} key={href as string}><span className="rd41-stat-icon"><IconComponent size={22} /></span><span><b>{label as string}</b><small>{description as string}</small></span><ArrowRight size={18} /></Link> })}</div>
  </CustomerAccountShell>
}
