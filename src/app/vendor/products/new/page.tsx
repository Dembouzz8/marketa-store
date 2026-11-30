import Link from "next/link"
import { redirect } from "next/navigation"

import { ProductForm } from "@/components/vendor/product-form"
import { createSupabaseServerClient } from "@/lib/supabase-server"
import { parseVendorCategories } from "@/lib/vendor-categories"

export default async function NewProductPage() {
  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect("/vendor/login")

  const { data: vendor } = await supabase
    .from("vendors")
    .select("id, is_active")
    .eq("user_id", user.id)
    .single()

  if (!vendor) redirect("/vendor/login?error=not_a_vendor")

  if (!vendor.is_active) {
    return (
      <div className="space-y-6">
        <Link
          href="/vendor/products"
          className="inline-flex text-sm font-medium text-zinc-500 hover:text-zinc-900"
        >
          ← Back to Products
        </Link>
        <section className="max-w-2xl rounded-xl border border-amber-200 bg-amber-50 p-6">
          <h1 className="text-2xl font-semibold text-zinc-900">
            Seller activation required
          </h1>
          <p className="mt-2 text-sm text-zinc-700">
            Your seller account is not active yet. Product creation becomes
            available after activation.
          </p>
        </section>
      </div>
    )
  }

  async function handleSuccess() {
    "use server"
    redirect("/vendor/products")
  }

  const { data: referenceRows, error: referenceError } = await supabase.rpc(
    "get_vendor_option_reference_data"
  )
  const categoryOptions = referenceError ? null : parseVendorCategories(referenceRows)

  return (
    <div className="space-y-6">
      <Link
        href="/vendor/products"
        className="inline-flex text-sm font-medium text-zinc-500 hover:text-zinc-900"
      >
        ← Back to Products
      </Link>
      <h1 className="text-2xl font-semibold text-zinc-900">Add New Product</h1>
      <ProductForm
        vendorId={vendor.id}
        onSuccess={handleSuccess}
        categoryOptions={categoryOptions}
      />
    </div>
  )
}
