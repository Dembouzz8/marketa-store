import { redirect } from "next/navigation"
import { CustomerAccountShell } from "@/components/customer-account-shell"
import { getCustomerOrderHistory, getCustomerOrderVendorNames, type CustomerOrder } from "@/lib/order-data-server"
import { createSupabaseServerClient } from "@/lib/supabase-server"
import { OrderHistory } from "./order-history"

export default async function CustomerOrdersPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const requestedStatus = (await searchParams).status
  const first = await getCustomerOrderHistory({ page: 1, pageSize: 100 })
  if (!first.ok) {
    if (first.code === "AUTH_REQUIRED") redirect("/account/login?next=%2Faccount%2Forders")
    return <CustomerAccountShell current="orders"><section className="rd41-data-error" role="alert">We couldn&apos;t load your orders right now. Please try again.</section></CustomerAccountShell>
  }
  const orders: CustomerOrder[] = [...first.data.orders]
  for (let page = 2; page <= Math.ceil(first.data.totalOrders / 100); page++) {
    const result = await getCustomerOrderHistory({ page, pageSize: 100 })
    if (!result.ok) return <CustomerAccountShell current="orders"><section className="rd41-data-error" role="alert">We couldn&apos;t load your complete order history. Please try again.</section></CustomerAccountShell>
    orders.push(...result.data.orders)
  }
  const ids = [...new Set(orders.flatMap((order) => order.order_items.map((item) => item.product_id).filter((id): id is string => Boolean(id))))]
  const vendorNames = await getCustomerOrderVendorNames(orders)
  const previews: Record<string, { name: string; images: string[] | null }> = {}
  if (ids.length) {
    const supabase = await createSupabaseServerClient()
    const { data } = await supabase.from("products").select("id, name, images").in("id", ids).eq("is_active", true)
    for (const row of data ?? []) previews[row.id] = { name: row.name, images: row.images }
  }
  return <CustomerAccountShell current="orders"><OrderHistory orders={orders} previews={previews} vendorNames={vendorNames} initialFilter={requestedStatus === "pending" ? "pending" : "all"} /></CustomerAccountShell>
}
