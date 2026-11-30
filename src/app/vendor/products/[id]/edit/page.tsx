import Link from "next/link"
import { redirect } from "next/navigation"

import { ProductOptionsManager } from "@/components/vendor/product-options-manager"
import { ProductForm } from "@/components/vendor/product-form"
import { ProductVariantsManager } from "@/components/vendor/product-variants-manager"
import {
  VariantPublicationPanel,
  type VariantPublicationState,
} from "@/components/vendor/variant-publication-panel"
import { createSupabaseServerClient } from "@/lib/supabase-server"
import { parseVendorCategories } from "@/lib/vendor-categories"
import type { ProductVariant, VendorProduct } from "@/types"

function getPublicationState(
  product: VendorProduct,
  variants: ProductVariant[],
  variantsLoadFailed: boolean
): VariantPublicationState {
  if (
    variantsLoadFailed ||
    typeof product.is_active !== "boolean" ||
    variants.some((variant) => typeof variant.is_active !== "boolean")
  ) {
    return "unavailable"
  }

  if (product.is_active) {
    return variants.length > 0 && variants.every((variant) => variant.is_active)
      ? "published"
      : "unavailable"
  }

  return variants.every((variant) => !variant.is_active)
    ? "draft"
    : "unavailable"
}

export default async function EditProductPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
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
            Your seller account is not active yet. Product editing becomes
            available after activation.
          </p>
        </section>
      </div>
    )
  }

  const { data: productData } = await supabase
    .from("products")
    .select("*")
    .eq("id", id)
    .eq("vendor_id", vendor.id)
    .single()

  if (!productData) redirect("/vendor/products")

  const product = productData as VendorProduct
  const shouldLoadUniversalOptions =
    product.variant_mode === "none" || product.variant_mode === "options"
  const [variantsResponse, referenceResponse, configurationResponse] =
    await Promise.all([
      supabase
        .from("product_variants")
        .select(
          "id, product_id, vendor_id, size, colour, size_normalized, colour_normalized, stock, stock_version, is_active, created_at, updated_at"
        )
        .eq("product_id", product.id)
        .eq("vendor_id", vendor.id)
        .order("created_at", { ascending: true }),
      supabase.rpc("get_vendor_option_reference_data"),
      shouldLoadUniversalOptions
        ? supabase.rpc("get_vendor_product_option_configuration", {
            p_product_id: product.id,
          })
        : Promise.resolve({ data: null, error: null }),
    ])

  const variants = (variantsResponse.data ?? []) as ProductVariant[]
  const categoryOptions = referenceResponse.error
    ? null
    : parseVendorCategories(referenceResponse.data)
  const isVariantProduct = product.variant_mode !== "none"
  const publicationUiEnabled =
    process.env.VARIANT_PUBLICATION_UI_ENABLED === "true"
  const publicationState = getPublicationState(
    product,
    variants,
    Boolean(variantsResponse.error)
  )

  async function handleSuccess() {
    "use server"
    redirect("/vendor/products")
  }

  return (
    <div className="space-y-6">
      <Link
        href="/vendor/products"
        className="inline-flex text-sm font-medium text-zinc-500 hover:text-zinc-900"
      >
        ← Back to Products
      </Link>
      <h1 className="text-2xl font-semibold text-zinc-900">Edit Product</h1>
      <ProductForm
        product={product}
        vendorId={vendor.id}
        onSuccess={handleSuccess}
        categoryOptions={categoryOptions}
      />
      {isVariantProduct ? (
        <VariantPublicationPanel
          productId={product.id}
          publicationState={publicationState}
          enabled={publicationUiEnabled}
          combinationCount={variants.length}
          hasAvailableStock={variants.some((variant) => variant.stock > 0)}
        />
      ) : null}
      {product.variant_mode !== "options" ? (
        <ProductVariantsManager
          key={`legacy:${product.id}:${product.variant_mode}`}
          product={product}
          initialVariants={variants}
          initialLoadFailed={Boolean(variantsResponse.error)}
        />
      ) : null}
      {shouldLoadUniversalOptions ? (
        <ProductOptionsManager
          key={`options:${product.id}:${product.variant_mode}`}
          product={product}
          initialReferenceRows={referenceResponse.data}
          initialConfigurationRows={configurationResponse.data}
          initialLoadFailed={Boolean(
            referenceResponse.error || configurationResponse.error
          )}
        />
      ) : null}
    </div>
  )
}
