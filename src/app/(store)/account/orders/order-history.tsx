"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import Image from "next/image"
import { ArrowRight, ChevronDown, ChevronLeft, ChevronRight, Package, Search, ShoppingBag } from "lucide-react"
import { MuseAwning } from "@/components/muse-awning"
import { formatNairaFromKobo, presentOrderItemSnapshot, resolveStoredOrderTotalKobo } from "@/lib/order-item-snapshot"
import type { CustomerOrder } from "@/lib/order-data-server"

type Preview = { name: string; images: string[] | null }
const PAGE_SIZE = 10
const dateFormatter = new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Lagos" })

function OrderPreview({ order, previews }: { order: CustomerOrder; previews: Record<string, Preview> }) {
  return <div className="rd41-order-preview"><div className="rd41-thumbs" aria-hidden="true">{order.order_items.slice(0, 4).map((item) => { const image = item.product_id && previews[item.product_id]?.images?.[0]; return image ? <Image src={image} alt="" width={44} height={44} key={item.id} /> : <span key={item.id}><Package size={19} /></span> })}</div>{order.order_items[0] && <p>{order.order_items[0].product_id ? previews[order.order_items[0].product_id]?.name ?? "Historical product unavailable" : "Historical product unavailable"}{order.order_items.length > 1 && ` + ${order.order_items.length - 1} more`}</p>}</div>
}

export function OrderHistory({ orders, previews, initialFilter }: { orders: CustomerOrder[]; previews: Record<string, Preview>; initialFilter: string }) {
  const [filter, setFilter] = useState(initialFilter)
  const [search, setSearch] = useState("")
  const [page, setPage] = useState(1)
  const [expanded, setExpanded] = useState<string | null>(null)
  const statuses = useMemo(() => [...new Set(orders.map((order) => order.status.toLowerCase()))].sort(), [orders])
  const filtered = useMemo(() => orders.filter((order) => {
    if (filter !== "all" && order.status.toLowerCase() !== filter) return false
    const query = search.trim().toLocaleLowerCase()
    return !query || order.id.toLocaleLowerCase().includes(query) || order.order_items.some((item) => item.product_id && previews[item.product_id]?.name.toLocaleLowerCase().includes(query))
  }), [orders, previews, filter, search])
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const visible = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  const selectFilter = (value: string) => { setFilter(value); setPage(1); setExpanded(null) }
  return <>
    <header className="rd41-page-head"><MuseAwning /><h1>Order <em>history.</em></h1><p>Every order you have placed, newest first. Review payment status and order contents here.</p></header>
    <div className="rd41-order-tools"><div className="rd41-filter-chips" role="group" aria-label="Filter orders by status"><button type="button" aria-pressed={filter === "all"} onClick={() => selectFilter("all")}>All <span>{orders.length}</span></button>{statuses.map((status) => <button key={status} type="button" aria-pressed={filter === status} onClick={() => selectFilter(status)}>{status[0].toUpperCase() + status.slice(1)} <span>{orders.filter((order) => order.status.toLowerCase() === status).length}</span></button>)}</div><label className="rd41-order-search"><Search size={19} aria-hidden="true" /><span className="sr-only">Search orders by order number or product</span><input type="search" placeholder="Search order number or product" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} /></label></div>
    <p className="rd41-order-count">Showing <b>{filtered.length}</b> {filtered.length === 1 ? "order" : "orders"}</p>
    {visible.length ? <div className="rd41-order-list">{visible.map((order) => {
      const total = formatNairaFromKobo(resolveStoredOrderTotalKobo(order)) ?? "Total unavailable"
      const detailsOpen = expanded === order.id
      const groups = Object.groupBy(order.order_items, (item) => item.vendor_id)
      return <article className="rd41-order" key={order.id}><div className="rd41-order-top"><div><h2>Order {order.id.slice(0, 8).toUpperCase()} <span className="rd41-status" data-status={order.status.toLowerCase()}>{order.status}</span></h2><p>{order.created_at ? dateFormatter.format(new Date(order.created_at)) : "Date unavailable"}</p></div><div><b>{total}</b><small>{order.order_items.reduce((sum, item) => sum + item.quantity, 0)} items</small></div></div><OrderPreview order={order} previews={previews} /><button type="button" className="rd41-detail-toggle" aria-expanded={detailsOpen} aria-controls={`details-${order.id}`} onClick={() => setExpanded(detailsOpen ? null : order.id)}>{detailsOpen ? "Hide order details" : "View order details"}<ChevronDown size={17} aria-hidden="true" /></button>{detailsOpen && <div id={`details-${order.id}`} className="rd41-order-details">{Object.entries(groups).map(([vendorId, items], index) => <section key={vendorId}><h3>Vendor {index + 1}</h3>{(items ?? []).map((item) => { const snapshot = presentOrderItemSnapshot(item); const product = item.product_id ? previews[item.product_id] : null; return <div className="rd41-order-line" key={item.id}><span className="rd41-order-product-icon"><Package size={20} /></span><div><b>{product?.name ?? "Historical product unavailable"}</b>{snapshot.variant.options.length > 0 && <small>{snapshot.variant.options.map((option) => `${option.axisLabel}: ${option.valueLabel}`).join(" · ")}</small>}<small>Qty {item.quantity}</small></div><strong>{formatNairaFromKobo(snapshot.financial.grossAmountKobo) ?? "Amount unavailable"}</strong></div> })}</section>)}</div>}</article>
    })}</div> : <div className="rd41-empty"><MuseAwning /><ShoppingBag size={33} aria-hidden="true" /><h3>{orders.length ? "No matching orders" : "No orders yet"}</h3><p>{orders.length ? "Try a different search or status filter." : "Fill your basket from any vendor, check out once, and your order will show up here with its status."}</p>{orders.length ? <button type="button" className="rd41-secondary-button" onClick={() => { setSearch(""); selectFilter("all") }}>Clear filters</button> : <Link href="/products" className="rd41-primary-button">Browse the market <ArrowRight size={17} /></Link>}</div>}
    {pages > 1 && <nav className="rd41-pagination" aria-label="Order history pagination"><button type="button" disabled={page === 1} onClick={() => setPage(page - 1)} aria-label="Previous page"><ChevronLeft size={18} /></button><span>Page {page} of {pages}</span><button type="button" disabled={page === pages} onClick={() => setPage(page + 1)} aria-label="Next page"><ChevronRight size={18} /></button></nav>}
  </>
}
