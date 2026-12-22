"use client"

import { useEffect, useMemo, useRef, useState, useTransition } from "react"
import {
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Loader2,
  Star,
  Trash2,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { toast } from "@/components/ui/use-toast"
import { createSupabaseBrowserClient } from "@/lib/supabase-browser"
import { categoryMatchesSlug } from "@/lib/storefront"
import { cn, formatNaira } from "@/lib/utils"
import { resolveVendorCategoryCode } from "@/lib/vendor-categories"
import {
  parseStoredPriceOverride,
  parseVendorPriceText,
  type VendorPrice,
} from "@/lib/vendor/variant-pricing"
import type { VendorOptionCategory, VendorProduct } from "@/types"

interface ProductFormProps {
  product?: VendorProduct
  vendorId: string
  onSuccess: () => Promise<void>
  categoryOptions: VendorOptionCategory[] | null
}

type FormErrors = Partial<
  Record<"name" | "price" | "stock" | "category" | "images" | "form", string>
>
const LEGACY_CATEGORY = "__legacy__"

const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024
const MAX_PRODUCT_IMAGES = 6

const imageExtensions = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
} as const

function getImageExtension(mimeType: string) {
  return imageExtensions[mimeType as keyof typeof imageExtensions] ?? null
}

export function getVariantFormPublicationState(
  isActive: unknown
): "draft" | "published" | "unavailable" {
  if (isActive === true) return "published"
  if (isActive === false) return "draft"
  return "unavailable"
}

type ProductImageItem =
  | {
      id: string
      kind: "existing"
      url: string
    }
  | {
      id: string
      kind: "new"
      file: File
      previewUrl: string
    }

export function ProductForm({
  product,
  vendorId,
  onSuccess,
  categoryOptions,
}: ProductFormProps) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), [])
  const isVariantProduct = Boolean(
    product?.variant_mode && product.variant_mode !== "none"
  )
  const variantPublicationState = getVariantFormPublicationState(
    product?.is_active
  )
  const [name, setName] = useState(product?.name ?? "")
  const [description, setDescription] = useState(product?.description ?? "")
  const [price, setPrice] = useState(
    product ? String(product.price) : ""
  )
  const verifiedBasePrice = useRef<VendorPrice | null>(
    product ? parseVendorPriceText(String(product.price)) : null
  )
  const deliberatePriceEdit = useRef(false)
  const reconciliationBlocked = useRef(false)
  const completionBlocked = useRef(false)
  const priceReviewBlocked = useRef(false)
  const [reconciliationRequired, setReconciliationRequired] = useState(false)
  const [completionFailed, setCompletionFailed] = useState(false)
  const [priceReviewRequired, setPriceReviewRequired] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [stock, setStock] = useState(product ? String(product.stock) : "")
  const initialCategoryCode = product
    ? resolveVendorCategoryCode(product, categoryOptions ?? [])
    : null
  const initialCategorySelection =
    initialCategoryCode ?? (product ? LEGACY_CATEGORY : "")
  const [categorySelection, setCategorySelection] = useState(
    initialCategorySelection
  )
  const categoryLocked = Boolean(product?.category_code || product?.variant_mode === "options")
  const selectedCategory = categoryOptions?.find(
    (option) => option.code === categorySelection
  )
  const categoryChanged = categorySelection !== initialCategorySelection
  const categoryLabelMismatch = Boolean(
    product?.category_code &&
      product.category &&
      !categoryMatchesSlug(product.category, product.category_code)
  )
  const [isActive, setIsActive] = useState(product?.is_active ?? false)
  const [imageItems, setImageItems] = useState<ProductImageItem[]>(() =>
    (product?.images ?? []).map((url, index) => ({
      id: `existing-${product?.id ?? "new"}-${index}`,
      kind: "existing",
      url,
    }))
  )
  const [errors, setErrors] = useState<FormErrors>({})
  const [isPending, startTransition] = useTransition()
  const previewUrls = useRef(new Set<string>())
  const uploadedImageUrls = useRef(new Map<string, string>())
  const saveInFlight = useRef(false)
  const remainingImageSlots = Math.max(0, MAX_PRODUCT_IMAGES - imageItems.length)

  useEffect(() => {
    const urls = previewUrls.current
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url))
      urls.clear()
    }
  }, [])

  const validate = () => {
    const nextErrors: FormErrors = {}
    const parsedPrice = parseVendorPriceText(price)
    const numericStock = Number(stock)

    if (name.trim().length < 3) {
      nextErrors.name = "Product name must be at least 3 characters."
    }
    if (!parsedPrice) {
      nextErrors.price = "Enter an exact price from ₦0.01 to ₦9,999,999,999.99, with at most two decimal places."
    }
    if (
      !isVariantProduct &&
      (!stock || !Number.isFinite(numericStock) || numericStock < 0)
    ) {
      nextErrors.stock = "Stock must be zero or greater."
    }
    if (
      (!product || categoryChanged) &&
      (!selectedCategory || categoryLocked)
    ) {
      nextErrors.category = "Select an available catalogue category."
    }
    if (imageItems.length > MAX_PRODUCT_IMAGES) {
      nextErrors.images = "You can upload a maximum of 6 images."
    }

    setErrors(nextErrors)
    return Object.keys(nextErrors).length === 0
  }

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? [])
    const allowedFiles = files.filter((file) => getImageExtension(file.type))
    event.target.value = ""

    if (allowedFiles.length !== files.length) {
      setErrors((current) => ({
        ...current,
        images: "Only JPEG, PNG, and WebP images are supported.",
      }))
      return
    }

    if (allowedFiles.some((file) => file.size > MAX_IMAGE_SIZE_BYTES)) {
      setErrors((current) => ({
        ...current,
        images: "Each image must be 5 MiB or smaller.",
      }))
      return
    }

    if (allowedFiles.length > remainingImageSlots) {
      setErrors((current) => ({
        ...current,
        images: `You can add ${remainingImageSlots} more image${
          remainingImageSlots === 1 ? "" : "s"
        }. Products support a maximum of 6 images.`,
      }))
      return
    }

    const newItems = allowedFiles.map((file) => {
      const previewUrl = URL.createObjectURL(file)
      previewUrls.current.add(previewUrl)
      return {
        id: `new-${crypto.randomUUID()}`,
        kind: "new" as const,
        file,
        previewUrl,
      }
    })

    setErrors((current) => ({ ...current, images: undefined }))
    setImageItems((current) => [...current, ...newItems])
  }

  const moveImage = (fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex || toIndex < 0 || toIndex >= imageItems.length) {
      return
    }

    setImageItems((current) => {
      const next = [...current]
      const [moved] = next.splice(fromIndex, 1)
      next.splice(toIndex, 0, moved)
      return next
    })
  }

  const removeImage = (id: string) => {
    const item = imageItems.find((candidate) => candidate.id === id)
    if (item?.kind === "new") {
      URL.revokeObjectURL(item.previewUrl)
      previewUrls.current.delete(item.previewUrl)
    }
    setImageItems((current) =>
      current.filter((candidate) => candidate.id !== id)
    )
    uploadedImageUrls.current.delete(id)
    setErrors((current) => ({ ...current, images: undefined }))
  }

  const uploadImages = async (items: ProductImageItem[]) => {
    const uploadedImages = await Promise.all(
      items
        .filter(
          (item): item is Extract<ProductImageItem, { kind: "new" }> =>
            item.kind === "new"
        )
        .map(async (item) => {
          const previousUrl = uploadedImageUrls.current.get(item.id)
          if (previousUrl) return [item.id, previousUrl] as const
          const extension = getImageExtension(item.file.type)
          if (!extension) throw new Error("Unsupported image type.")

          const path = `${vendorId}/${crypto.randomUUID()}.${extension}`
          const { error } = await supabase.storage
            .from("product-images")
            .upload(path, item.file)

          if (error) throw error

          const { data } = supabase.storage
            .from("product-images")
            .getPublicUrl(path)

          uploadedImageUrls.current.set(item.id, data.publicUrl)
          return [item.id, data.publicUrl] as const
        })
    )

    return new Map(uploadedImages)
  }

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (saveInFlight.current || reconciliationBlocked.current ||
        completionBlocked.current || priceReviewBlocked.current) return
    if (!validate()) return
    const intendedPrice = parseVendorPriceText(price)
    if (!intendedPrice) return
    saveInFlight.current = true
    setIsSaving(true)

    startTransition(async () => {
      setErrors({})
      let saveStage: "upload" | "product" = "upload"

      try {
        if (product && !verifiedBasePrice.current) {
          setErrors({ form: "The stored base price could not be verified. Reload this product before saving." })
          return
        }
        const uploadedImages = await uploadImages(imageItems)
        const imageUrls = imageItems.map((item) =>
          item.kind === "existing" ? item.url : uploadedImages.get(item.id) ?? ""
        )

        if (
          imageUrls.length > MAX_PRODUCT_IMAGES ||
          imageUrls.some((url) => !url)
        ) {
          throw new Error("Invalid product image state.")
        }

        const oldPrice = verifiedBasePrice.current
        const priceChanged = !product ||
          (deliberatePriceEdit.current && oldPrice?.kobo !== intendedPrice.kobo)
        const payload = {
          vendor_id: vendorId,
          name: name.trim(),
          description: description.trim() || null,
          ...(priceChanged ? { price: intendedPrice.naira } : {}),
          ...(!product || categoryChanged
            ? { category: selectedCategory!.name }
            : {}),
          images: imageUrls,
          ...(isVariantProduct
            ? {}
            : {
                stock: Number(stock),
                is_active: isActive,
              }),
        }

        saveStage = "product"
        if (product) {
          let update = supabase.from("products").update(payload)
            .eq("id", product.id).eq("vendor_id", vendorId)
          if (priceChanged) update = update.eq("price", oldPrice!.naira)
          let response: { data: unknown; error: unknown } | null = null
          try {
            response = await update.select("id, vendor_id, price").maybeSingle()
          } catch {
            response = { data: null, error: true }
          }
          const row = response?.data
          const readPrice = parseStoredPriceOverride(
            row && typeof row === "object" ? { price_override: (row as { price?: unknown }).price } : null
          )
          if (response && response.error === null &&
              Object.prototype.hasOwnProperty.call(response, "data") &&
              row && typeof row === "object" &&
              (row as { id?: unknown }).id === product.id &&
              (row as { vendor_id?: unknown }).vendor_id === vendorId &&
              readPrice.valid && readPrice.price &&
              (!priceChanged || readPrice.price.kobo === intendedPrice.kobo)) {
            verifiedBasePrice.current = readPrice.price
            setPrice(String(readPrice.price.naira))
            deliberatePriceEdit.current = false
          } else {
            let fresh: { data: unknown; error: unknown } | null = null
            try {
              fresh = await supabase.from("products").select("id, vendor_id, price")
                .eq("id", product.id).eq("vendor_id", vendorId).maybeSingle()
            } catch {
              // An uncertain mutation cannot be repeated without a verified owned read.
            }
            const freshRow = fresh?.data
            const freshPrice = parseStoredPriceOverride(
              freshRow && typeof freshRow === "object" && !Array.isArray(freshRow)
                ? { price_override: (freshRow as { price?: unknown }).price } : null
            )
            if (fresh && fresh.error === null &&
                Object.prototype.hasOwnProperty.call(fresh, "data") &&
                freshRow && typeof freshRow === "object" &&
                (freshRow as { id?: unknown }).id === product.id &&
                (freshRow as { vendor_id?: unknown }).vendor_id === vendorId &&
                freshPrice.valid && freshPrice.price) {
              verifiedBasePrice.current = freshPrice.price
              if (priceChanged) {
                priceReviewBlocked.current = true
                setPriceReviewRequired(true)
              } else {
                setPrice(String(freshPrice.price.naira))
                deliberatePriceEdit.current = false
              }
              setErrors({ form: priceChanged
                ? `The base price changed or the save could not be confirmed. Current stored price: ${formatNaira(freshPrice.price.naira)}. Review your unsaved price and save again deliberately.`
                : "The product save could not be confirmed. Review current product details before saving again." })
            } else {
              reconciliationBlocked.current = true
              setReconciliationRequired(true)
              verifiedBasePrice.current = null
              setErrors({ form: "The product save could not be confirmed and the product is unavailable. Reload before trying again." })
            }
            return
          }
        } else {
          const { error } = await supabase.from("products").insert(payload)
          if (error) throw error
        }

        toast({ title: product ? "Product updated" : "Product created" })
        try {
          await onSuccess()
        } catch {
          completionBlocked.current = true
          setCompletionFailed(true)
          setErrors({ form: "Product saved, but navigation did not finish. Reload the product list before making another change." })
        }
      } catch {
        const message =
          saveStage === "upload"
            ? "We couldn't upload the product images. Please try again."
            : "We couldn't save the product. Please try again."
        setErrors({ form: message })
        toast({
          title: "Could not save product",
          description: message,
          variant: "destructive",
        })
      } finally {
        saveInFlight.current = false
        setIsSaving(false)
      }
    })
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="max-w-3xl space-y-6 rounded-xl border border-zinc-200 bg-white p-6 shadow-sm"
    >
      {errors.form && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">
          {errors.form}
        </p>
      )}
      {priceReviewRequired && !reconciliationRequired && (
        <Button type="button" variant="outline" disabled={isSaving}
          onClick={() => { priceReviewBlocked.current = false; setPriceReviewRequired(false) }}>
          Review current price and keep my draft
        </Button>
      )}

      <div className="grid gap-5 sm:grid-cols-2">
        <label className="sm:col-span-2">
          <span className="mb-2 block text-sm font-medium text-zinc-700">
            Product Name
          </span>
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="h-11 rounded-lg border-zinc-200"
            required
          />
          {errors.name && (
            <p className="mt-1 text-xs text-red-500">{errors.name}</p>
          )}
        </label>

        <label className="sm:col-span-2">
          <span className="mb-2 block text-sm font-medium text-zinc-700">
            Description
          </span>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            rows={4}
            className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none transition-colors placeholder:text-zinc-400 focus:border-amber-500"
          />
        </label>

        <label>
          <span className="mb-2 block text-sm font-medium text-zinc-700">
            Price in Naira
          </span>
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-zinc-500">
              ₦
            </span>
            <Input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={price}
              onChange={(event) => {
                if (saveInFlight.current) return
                deliberatePriceEdit.current = true
                setPrice(event.target.value)
              }}
              disabled={isSaving}
              className="h-11 rounded-lg border-zinc-200 pl-8"
              required
            />
          </div>
          {errors.price && (
            <p className="mt-1 text-xs text-red-500">{errors.price}</p>
          )}
        </label>

        <label>
          <span className="mb-2 block text-sm font-medium text-zinc-700">
            Stock Quantity
          </span>
          {isVariantProduct ? (
            <div className="flex h-11 items-center rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-600">
              {product?.variant_mode === "options"
                ? "Managed per option combination"
                : "Managed per size or colour combination"}
            </div>
          ) : (
            <>
              <Input
                type="number"
                value={stock}
                min={0}
                onChange={(event) => setStock(event.target.value)}
                className="h-11 rounded-lg border-zinc-200"
                required
              />
              {errors.stock && (
                <p className="mt-1 text-xs text-red-500">{errors.stock}</p>
              )}
            </>
          )}
        </label>

        <div>
          <span className="mb-2 block text-sm font-medium text-zinc-700">
            Category
          </span>
          {categoryLocked ? (
            <div className="flex min-h-11 items-center rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-700">
              {selectedCategory?.name ?? product?.category ?? "Unknown category"}
            </div>
          ) : (
            <select
              id="product-category"
              aria-label="Category"
              value={categorySelection}
              onChange={(event) => setCategorySelection(event.target.value)}
              disabled={!categoryOptions}
              className="h-11 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-900 outline-none focus:border-amber-500 disabled:bg-zinc-100"
            >
              <option value="" disabled>Select a category</option>
              {categorySelection === LEGACY_CATEGORY && product ? (
                <option value={LEGACY_CATEGORY}>
                  {product.category ?? "Unclassified"} (legacy; unchanged)
                </option>
              ) : null}
              {categoryOptions?.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.name}
                </option>
              ))}
            </select>
          )}
          {!categoryOptions && !categoryLocked ? (
            <p className="mt-1 text-xs text-amber-700">
              Catalogue categories could not be loaded. Existing category is preserved; new products cannot be created.
            </p>
          ) : null}
          {categoryLabelMismatch ? (
            <p className="mt-1 text-xs text-amber-700">
              This product has an existing category mismatch. Its saved catalogue label has not been changed.
            </p>
          ) : null}
          {errors.category ? (
            <p className="mt-1 text-xs text-red-500">{errors.category}</p>
          ) : null}
        </div>

        <label>
          <span className="mb-2 block text-sm font-medium text-zinc-700">
            Status
          </span>
          {isVariantProduct ? (
            <div
              className={cn(
                "min-h-11 rounded-lg border px-3 py-2 text-sm",
                variantPublicationState === "published"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : variantPublicationState === "draft"
                    ? "border-amber-200 bg-amber-50 text-amber-800"
                    : "border-zinc-200 bg-zinc-50 text-zinc-600"
              )}
            >
              <span className="block font-medium">
                {variantPublicationState === "published"
                  ? "Published"
                  : variantPublicationState === "draft"
                    ? "Draft"
                    : "State unavailable"}
              </span>
              <span className="mt-0.5 block text-xs">
                {variantPublicationState === "published"
                  ? "Publication management is handled separately. Unpublish this product before changing its variant structure."
                  : variantPublicationState === "draft"
                    ? "Publication management is handled separately."
                    : "Publication state could not be confirmed. Structural variant changes remain unavailable."}
              </span>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setIsActive((value) => !value)}
              className={cn(
                "flex h-11 w-full items-center justify-between rounded-lg border px-3 text-sm font-medium",
                isActive
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-zinc-200 bg-zinc-50 text-zinc-500"
              )}
            >
              <span>{isActive ? "Active" : "Inactive"}</span>
              <span
                className={cn(
                  "relative h-6 w-11 rounded-full transition-colors",
                  isActive ? "bg-emerald-500" : "bg-zinc-300"
                )}
              >
                <span
                  className={cn(
                    "absolute left-0 top-1 size-4 rounded-full bg-white transition-transform",
                    isActive ? "translate-x-6" : "translate-x-1"
                  )}
                />
              </span>
            </button>
          )}
        </label>
      </div>

      <div>
        <span className="mb-2 block text-sm font-medium text-zinc-700">
          Images
        </span>
        <label className="flex min-h-36 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-zinc-300 bg-zinc-50 px-4 py-6 text-center transition-colors hover:border-amber-500 hover:bg-amber-50">
          <ImagePlus className="size-8 text-zinc-400" />
          <span className="mt-2 text-sm font-medium text-zinc-700">
            Upload product images
          </span>
          <span className="mt-1 text-xs text-zinc-500">
            JPEG, PNG, or WebP. Maximum 6 images. {remainingImageSlots} slot
            {remainingImageSlots === 1 ? "" : "s"} remaining.
          </span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            disabled={isPending}
            className="sr-only"
            onChange={handleFileChange}
          />
        </label>
        {errors.images && (
          <p className="mt-2 text-xs text-red-500">{errors.images}</p>
        )}

        {imageItems.length > 0 && (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {imageItems.map((item, index) => {
              const previewUrl =
                item.kind === "existing" ? item.url : item.previewUrl
              const previewAlt =
                item.kind === "existing"
                  ? `Product image ${index + 1}`
                  : item.file.name

              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-zinc-200 bg-white p-2"
                >
                  <div className="relative aspect-square overflow-hidden rounded-lg bg-zinc-100">
                    <img
                      src={previewUrl}
                      alt={previewAlt}
                      className="size-full object-cover"
                    />
                    {index === 0 && (
                      <span className="absolute left-2 top-2 rounded-full bg-amber-500 px-2 py-1 text-xs font-semibold text-zinc-900">
                        Primary
                      </span>
                    )}
                    {item.kind === "new" && (
                      <span className="absolute right-2 top-2 rounded-full bg-zinc-900/80 px-2 py-1 text-xs font-medium text-white">
                        New
                      </span>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    <button
                      type="button"
                      onClick={() => moveImage(index, 0)}
                      disabled={isPending || index === 0}
                      className="inline-flex min-h-9 items-center gap-1 rounded-md border border-zinc-200 px-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-40"
                      aria-label={`Make image ${index + 1} primary`}
                    >
                      <Star className="size-3.5" />
                      Primary
                    </button>
                    <button
                      type="button"
                      onClick={() => moveImage(index, index - 1)}
                      disabled={isPending || index === 0}
                      className="inline-flex size-9 items-center justify-center rounded-md border border-zinc-200 text-zinc-700 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-40"
                      aria-label={`Move image ${index + 1} left`}
                    >
                      <ChevronLeft className="size-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveImage(index, index + 1)}
                      disabled={isPending || index === imageItems.length - 1}
                      className="inline-flex size-9 items-center justify-center rounded-md border border-zinc-200 text-zinc-700 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-40"
                      aria-label={`Move image ${index + 1} right`}
                    >
                      <ChevronRight className="size-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeImage(item.id)}
                      disabled={isPending}
                      className="inline-flex size-9 items-center justify-center rounded-md border border-red-200 text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                      aria-label={`Remove image ${index + 1}`}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <div className="flex flex-col-reverse gap-3 border-t border-zinc-200 pt-5 sm:flex-row sm:justify-end">
        <Button
          type="submit"
          disabled={isPending || isSaving || reconciliationRequired || completionFailed || priceReviewRequired}
          className="h-11 rounded-lg bg-amber-500 px-6 font-semibold text-zinc-900 hover:bg-amber-400"
        >
          {isPending ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              Saving
            </>
          ) : product ? (
            "Save Changes"
          ) : (
            "Create Product"
          )}
        </Button>
      </div>
    </form>
  )
}
