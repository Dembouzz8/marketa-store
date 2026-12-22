"use client"

import { Loader2, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react"
import { useRouter } from "next/navigation"
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { VariantPriceEditor } from "@/components/vendor/variant-price-editor"
import { createSupabaseBrowserClient } from "@/lib/supabase-browser"
import { cn } from "@/lib/utils"
import { resolveVendorCategoryCode } from "@/lib/vendor-categories"
import { updateVendorVariantPrice } from "@/lib/vendor/variant-price-update"
import {
  attachPricedOptionVariants,
  parseStoredPriceOverride,
  vendorPriceToRpcNumeric,
  type VerifiedPriceOverride,
  type VendorPriceChoice,
} from "@/lib/vendor/variant-pricing"
import type {
  ProductOptionValueKind,
  PricedVendorProductOptionConfiguration,
  VendorOptionCategory,
  VendorOptionDefinition,
  VendorOptionReferenceData,
  VendorOptionSizeSystem,
  VendorOptionTemplate,
  VendorOptionUnit,
  VendorProduct,
  VendorProductOptionAxis,
  VendorProductOptionConfiguration,
  VendorProductOptionValue,
  VendorProductOptionVariant,
} from "@/types"

interface ProductOptionsManagerProps {
  product: VendorProduct
  initialReferenceRows: unknown
  initialConfigurationRows: unknown
  initialLoadFailed: boolean
  priceWritesEnabled?: boolean
}

type Feedback = {
  tone: "success" | "error" | "info"
  message: string
}

type RpcOutcome = {
  outcome: string
  row: Record<string, unknown>
}

type DeleteTarget =
  | { kind: "axis"; id: string; label: string }
  | { kind: "value"; id: string; label: string }
  | { kind: "variant"; variant: VendorProductOptionVariant; label: string }

type SupabaseRpcResponse = PromiseLike<{ data: unknown; error: unknown }>

const MAX_LABEL_LENGTH = 80
const MAX_POSTGRES_INTEGER = 2_147_483_647
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const HEX_COLOUR_PATTERN = /^#[0-9a-f]{6}$/i

const outcomeMessages: Record<string, string> = {
  access_denied:
    "Your seller session cannot manage these options. Sign in again if your session expired.",
  invalid_input: "Review the entered values and try again.",
  invalid_state:
    "This product is no longer an eligible inactive, zero-stock option draft.",
  not_found: "The requested product option record no longer exists.",
  order_history_exists:
    "Products with order history cannot be converted to universal options.",
  duplicate_axis: "That option axis is already configured for this product.",
  duplicate_value: "That value already exists on this option axis.",
  duplicate_combination: "That exact option combination already exists.",
  limit_reached: "This product has reached the configured option limit.",
  unsafe_state:
    "This structure cannot change while variant combinations depend on it.",
  value_in_use:
    "This value is used by a variant combination and cannot be changed or deleted.",
  historical_reference:
    "This variant is preserved because it is referenced by order history.",
  conflict:
    "This variant changed elsewhere. The authoritative configuration has been refreshed.",
  operation_failed: "The operation could not be completed. Please try again.",
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

function isString(value: unknown): value is string {
  return typeof value === "string"
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string"
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === "boolean"
}

function isInteger(value: unknown): value is number {
  return Number.isSafeInteger(value)
}

function isNonnegativeInteger(value: unknown): value is number {
  return isInteger(value) && value >= 0
}

function isNullableNumber(value: unknown): value is number | null {
  return value === null || (typeof value === "number" && Number.isFinite(value))
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value)
}

function parseArray<T>(
  value: unknown,
  parser: (item: unknown) => T | null
): T[] | null {
  if (!Array.isArray(value)) return null
  const parsed: T[] = []
  for (const item of value) {
    const result = parser(item)
    if (!result) return null
    parsed.push(result)
  }
  return parsed
}

function parseCategory(value: unknown): VendorOptionCategory | null {
  if (
    !isRecord(value) ||
    !isString(value.code) ||
    !isString(value.name) ||
    !isNonnegativeInteger(value.sort_order)
  ) {
    return null
  }
  return { code: value.code, name: value.name, sort_order: value.sort_order }
}

function parseOptionDefinition(
  value: unknown
): VendorOptionDefinition | null {
  if (!isRecord(value)) return null
  const valueKind = value.value_kind
  if (
    !isString(value.code) ||
    !isString(value.name) ||
    !["label", "measurement", "colour"].includes(String(valueKind)) ||
    !isNullableString(value.dimension_code) ||
    !isBoolean(value.requires_unit) ||
    !isBoolean(value.requires_size_system) ||
    !isNonnegativeInteger(value.sort_order)
  ) {
    return null
  }
  return {
    code: value.code,
    name: value.name,
    value_kind: valueKind as ProductOptionValueKind,
    dimension_code: value.dimension_code,
    requires_unit: value.requires_unit,
    requires_size_system: value.requires_size_system,
    sort_order: value.sort_order,
  }
}

function parseUnit(value: unknown): VendorOptionUnit | null {
  if (
    !isRecord(value) ||
    !isString(value.code) ||
    !isString(value.name) ||
    !isString(value.symbol) ||
    !isString(value.dimension_code) ||
    !isNonnegativeInteger(value.sort_order)
  ) {
    return null
  }
  return {
    code: value.code,
    name: value.name,
    symbol: value.symbol,
    dimension_code: value.dimension_code,
    sort_order: value.sort_order,
  }
}

function parseSizeSystem(value: unknown): VendorOptionSizeSystem | null {
  if (
    !isRecord(value) ||
    !isString(value.code) ||
    !isString(value.name) ||
    !isNonnegativeInteger(value.sort_order)
  ) {
    return null
  }
  return { code: value.code, name: value.name, sort_order: value.sort_order }
}

function parseTemplate(value: unknown): VendorOptionTemplate | null {
  if (
    !isRecord(value) ||
    !isString(value.category_code) ||
    !isString(value.option_code) ||
    !isNonnegativeInteger(value.sort_order) ||
    !isNullableString(value.default_unit_code) ||
    !isNullableString(value.default_size_system_code)
  ) {
    return null
  }
  return {
    category_code: value.category_code,
    option_code: value.option_code,
    sort_order: value.sort_order,
    default_unit_code: value.default_unit_code,
    default_size_system_code: value.default_size_system_code,
  }
}

function parseReferenceData(value: unknown): VendorOptionReferenceData | null {
  if (!isRecord(value)) return null
  const categories = parseArray(value.categories, parseCategory)
  const options = parseArray(value.options, parseOptionDefinition)
  const units = parseArray(value.units, parseUnit)
  const sizeSystems = parseArray(value.size_systems, parseSizeSystem)
  const templates = parseArray(value.templates, parseTemplate)
  if (!categories || !options || !units || !sizeSystems || !templates) {
    return null
  }
  return { categories, options, units, size_systems: sizeSystems, templates }
}

function parseOptionValue(value: unknown): VendorProductOptionValue | null {
  if (
    !isRecord(value) ||
    !isUuid(value.id) ||
    !isString(value.display_label) ||
    !isNullableNumber(value.numeric_value) ||
    !isNullableString(value.swatch_hex) ||
    !isNonnegativeInteger(value.sort_order)
  ) {
    return null
  }
  return {
    id: value.id,
    display_label: value.display_label,
    numeric_value: value.numeric_value,
    swatch_hex: value.swatch_hex,
    sort_order: value.sort_order,
  }
}

function parseAxis(value: unknown): VendorProductOptionAxis | null {
  if (!isRecord(value)) return null
  const values = parseArray(value.values, parseOptionValue)
  if (
    !isUuid(value.id) ||
    !isString(value.option_code) ||
    !isString(value.display_name) ||
    !isInteger(value.position) ||
    !isNullableString(value.unit_code) ||
    !isNullableString(value.size_system_code) ||
    !values
  ) {
    return null
  }
  return {
    id: value.id,
    option_code: value.option_code,
    display_name: value.display_name,
    position: value.position,
    unit_code: value.unit_code,
    size_system_code: value.size_system_code,
    values,
  }
}

function parseVariant(value: unknown): VendorProductOptionVariant | null {
  if (!isRecord(value)) return null
  const selectedValueIds = parseArray(value.selected_value_ids, (item) =>
    isUuid(item) ? item : null
  )
  if (
    !isUuid(value.id) ||
    !isNonnegativeInteger(value.stock) ||
    !isNonnegativeInteger(value.stock_version) ||
    !isBoolean(value.is_active) ||
    !selectedValueIds
  ) {
    return null
  }
  return {
    id: value.id,
    stock: value.stock,
    stock_version: value.stock_version,
    is_active: value.is_active,
    selected_value_ids: selectedValueIds,
  }
}

function parseConfiguration(
  value: unknown
): VendorProductOptionConfiguration | null {
  if (!isRecord(value)) return null
  const axes = parseArray(value.axes, parseAxis)
  const variants = parseArray(value.variants, parseVariant)
  const variantMode = value.variant_mode
  if (
    !isUuid(value.product_id) ||
    !isNullableString(value.category_code) ||
    !["none", "size", "colour", "size_colour", "options"].includes(
      String(variantMode)
    ) ||
    !isBoolean(value.is_active) ||
    !isNonnegativeInteger(value.parent_stock) ||
    !axes ||
    !variants
  ) {
    return null
  }
  if (new Set(variants.map((variant) => variant.id.toLowerCase())).size !== variants.length) {
    return null
  }
  return {
    product_id: value.product_id,
    category_code: value.category_code,
    variant_mode:
      variantMode as VendorProductOptionConfiguration["variant_mode"],
    is_active: value.is_active,
    parent_stock: value.parent_stock,
    axes,
    variants,
  }
}

function firstRpcRecord(data: unknown): Record<string, unknown> | null {
  if (!Array.isArray(data) || data.length !== 1 || !isRecord(data[0])) {
    return null
  }
  return data[0]
}

function parseReferenceRows(data: unknown): VendorOptionReferenceData | null {
  const row = firstRpcRecord(data)
  if (!row || row.outcome !== "ok") return null
  return parseReferenceData(row.reference_data)
}

function parseConfigurationRows(
  data: unknown
): VendorProductOptionConfiguration | null {
  const row = firstRpcRecord(data)
  if (!row || row.outcome !== "ok") return null
  return parseConfiguration(row.configuration)
}

// A price belongs to an explicit, fully resolvable combination. The structural
// parser still owns the visible axes and inventory; this gate only establishes
// that every selected UUID identifies exactly one value on exactly one axis.
function hasResolvableCombinationIdentities(
  configuration: VendorProductOptionConfiguration
): boolean {
  const axisIds = new Set<string>()
  const optionCodes = new Set<string>()
  const positions = new Set<number>()
  const valueAxis = new Map<string, string>()
  if (configuration.axes.length > 3) return false
  if (configuration.axes.length === 0 && configuration.variants.length > 0) return false
  for (const axis of configuration.axes) {
    const axisId = axis.id.toLowerCase()
    if (!isUuid(axis.id) || axisIds.has(axisId) ||
        !axis.option_code || optionCodes.has(axis.option_code) ||
        !Number.isSafeInteger(axis.position) || axis.position < 1 ||
        positions.has(axis.position)) return false
    axisIds.add(axisId)
    optionCodes.add(axis.option_code)
    positions.add(axis.position)
    for (const value of axis.values) {
      const valueId = value.id.toLowerCase()
      if (!isUuid(value.id) || valueAxis.has(valueId) ||
          !value.display_label.trim()) return false
      valueAxis.set(valueId, axisId)
    }
  }
  const variantIds = new Set<string>()
  const selections = new Set<string>()
  for (const variant of configuration.variants) {
    const variantId = variant.id.toLowerCase()
    if (!isUuid(variant.id) || variantIds.has(variantId) ||
        variant.selected_value_ids.length !== axisIds.size) return false
    variantIds.add(variantId)
    const selectedIds = new Set<string>()
    const selectedAxes = new Set<string>()
    for (const selectedId of variant.selected_value_ids) {
      const canonicalId = selectedId.toLowerCase()
      const axisId = valueAxis.get(canonicalId)
      if (!isUuid(selectedId) || selectedIds.has(canonicalId) ||
          !axisId || selectedAxes.has(axisId)) return false
      selectedIds.add(canonicalId)
      selectedAxes.add(axisId)
    }
    if (selectedAxes.size !== axisIds.size) return false
    const selection = [...selectedIds].sort().join(":")
    if (selections.has(selection)) return false
    selections.add(selection)
  }
  return true
}

function pricedConfigurationFromRows(
  configuration: VendorProductOptionConfiguration | null,
  rows: unknown
): PricedVendorProductOptionConfiguration | null {
  const row = firstRpcRecord(rows)
  return configuration && row?.outcome === "ok" &&
      hasResolvableCombinationIdentities(configuration)
    ? attachPricedOptionVariants(configuration, row.configuration)
    : null
}

function isReadEnvelope(value: unknown): value is { data: unknown; error: null } {
  return isRecord(value) &&
    Object.prototype.hasOwnProperty.call(value, "data") &&
    Object.prototype.hasOwnProperty.call(value, "error") &&
    value.error === null
}

function verifiedParentFromRead(value: unknown, owned: VendorProduct): VendorProduct | null {
  if (!isRecord(value) || value.id !== owned.id || value.vendor_id !== owned.vendor_id ||
      value.variant_mode !== owned.variant_mode ||
      !isNonnegativeInteger(value.stock) || typeof value.is_active !== "boolean" ||
      value.category_code !== owned.category_code) return null
  const price = parseStoredPriceOverride({ price_override: value.price })
  return price.valid && price.price ? {
    ...owned, price: price.price.naira, stock: value.stock,
    is_active: value.is_active,
  } : null
}

function configurationAgreesWithParent(
  configuration: VendorProductOptionConfiguration | null,
  parent: VendorProduct
) {
  return !!configuration && configuration.product_id === parent.id &&
    configuration.variant_mode === parent.variant_mode &&
    configuration.category_code === parent.category_code &&
    configuration.parent_stock === parent.stock &&
    configuration.is_active === parent.is_active
}

function parseOutcome(data: unknown): RpcOutcome | null {
  const row = firstRpcRecord(data)
  return row && isString(row.outcome) ? { outcome: row.outcome, row } : null
}

function hasValidMutationIdentity(key: string, result: RpcOutcome) {
  if (key.startsWith("axis:")) return isUuid(result.row.axis_id)
  if (key.startsWith("value:")) return isUuid(result.row.value_id)
  if (key === "variant:create" || key.startsWith("variant:stock:")) {
    return (
      isUuid(result.row.variant_id) &&
      isNonnegativeInteger(result.row.result_stock_version)
    )
  }
  if (key.startsWith("variant:delete:")) return isUuid(result.row.variant_id)
  return false
}

function parseWholeNumber(value: string, maximum = MAX_POSTGRES_INTEGER) {
  if (!/^\d+$/.test(value.trim())) return null
  const number = Number(value)
  return Number.isSafeInteger(number) && number <= maximum ? number : null
}

function feedbackClass(tone: Feedback["tone"]) {
  if (tone === "success") return "border-emerald-200 bg-emerald-50 text-emerald-800"
  if (tone === "error") return "border-red-200 bg-red-50 text-red-700"
  return "border-blue-200 bg-blue-50 text-blue-800"
}

function controlledMessage(outcome: string, fallback: string) {
  return outcomeMessages[outcome] ?? fallback
}

export function getUniversalOptionPublicationState(
  parentActive: unknown,
  configurationActive: unknown,
  variantStates: unknown[]
): "draft" | "published" | "unavailable" {
  if (
    parentActive === true &&
    configurationActive === true &&
    variantStates.every((variantActive) => variantActive === true)
  ) {
    return "published"
  }
  if (
    parentActive === false &&
    configurationActive === false &&
    variantStates.every((variantActive) => variantActive === false)
  ) {
    return "draft"
  }
  return "unavailable"
}

export function canEditUniversalOptionStructure(
  parentActive: unknown,
  configurationActive: unknown,
  variantStates: unknown[]
) {
  return (
    getUniversalOptionPublicationState(
      parentActive,
      configurationActive,
      variantStates
    ) === "draft"
  )
}

export function ProductOptionsManager({
  product: initialProduct,
  initialReferenceRows,
  initialConfigurationRows,
  initialLoadFailed,
  priceWritesEnabled = false,
}: ProductOptionsManagerProps) {
  const router = useRouter()
  const supabase = useMemo(() => createSupabaseBrowserClient(), [])
  const parsedReference = parseReferenceRows(initialReferenceRows)
  const parsedConfiguration = parseConfigurationRows(initialConfigurationRows)
  const initialPricedConfiguration = pricedConfigurationFromRows(
    parsedConfiguration, initialConfigurationRows
  )
  const initialPrice = parseStoredPriceOverride({ price_override: initialProduct.price })
  const initialPricingReady = Boolean(
    !initialLoadFailed && parsedReference && initialPricedConfiguration &&
    initialPrice.valid && initialPrice.price &&
    configurationAgreesWithParent(parsedConfiguration, initialProduct)
  )
  const [product, setProduct] = useState(initialProduct)
  const [referenceData, setReferenceData] = useState(parsedReference)
  const [configuration, setConfiguration] = useState(parsedConfiguration)
  const [pricedConfiguration, setPricedConfiguration] = useState(
    initialPricingReady ? initialPricedConfiguration : null
  )
  const [pricingReadReady, setPricingReadReady] = useState(initialPricingReady)
  const verifiedProduct = useRef(initialProduct)
  const verifiedPricing = useRef(initialPricingReady ? initialPricedConfiguration : null)
  const verifiedPricingReady = useRef(initialPricingReady)
  const operationInFlight = useRef(false)
  const priceWritesEnabledRef = useRef(priceWritesEnabled)
  useLayoutEffect(() => { priceWritesEnabledRef.current = priceWritesEnabled }, [priceWritesEnabled])
  const readGeneration = useRef(0)
  const routePropsMounted = useRef(false)
  const routeEventGeneration = useRef(0)
  const [pendingOperation, setPendingOperation] = useState<string | null>(null)
  const [requiresRefresh, setRequiresRefresh] = useState(false)
  const [feedback, setFeedback] = useState<Feedback | null>(
    initialLoadFailed || !parsedReference || !parsedConfiguration
      ? {
          tone: "error",
          message:
            "Universal option data could not be loaded safely. Reload it before making changes.",
        }
      : null
  )
  const [configurationConfirmed, setConfigurationConfirmed] = useState(false)
  const [newOptionCode, setNewOptionCode] = useState("")
  const [axisDisplayName, setAxisDisplayName] = useState("")
  const [axisPosition, setAxisPosition] = useState("1")
  const [axisUnitCode, setAxisUnitCode] = useState("")
  const [axisSizeSystemCode, setAxisSizeSystemCode] = useState("")
  const [editingAxisId, setEditingAxisId] = useState<string | null>(null)
  const [editAxisDisplayName, setEditAxisDisplayName] = useState("")
  const [editAxisPosition, setEditAxisPosition] = useState("1")
  const [editAxisUnitCode, setEditAxisUnitCode] = useState("")
  const [editAxisSizeSystemCode, setEditAxisSizeSystemCode] = useState("")
  const [valueAxisId, setValueAxisId] = useState<string | null>(null)
  const [editingValueId, setEditingValueId] = useState<string | null>(null)
  const [valueLabel, setValueLabel] = useState("")
  const [valueNumeric, setValueNumeric] = useState("")
  const [valueSwatch, setValueSwatch] = useState("")
  const [valueSortOrder, setValueSortOrder] = useState("0")
  const [selectedValues, setSelectedValues] = useState<Record<string, string>>({})
  const [variantStock, setVariantStock] = useState("0")
  const [editingStockId, setEditingStockId] = useState<string | null>(null)
  const [stockDraft, setStockDraft] = useState("")
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null)

  const optionByCode = useMemo(
    () => new Map(referenceData?.options.map((option) => [option.code, option])),
    [referenceData]
  )
  const unitByCode = useMemo(
    () => new Map(referenceData?.units.map((unit) => [unit.code, unit])),
    [referenceData]
  )
  const valueById = useMemo(() => {
    const entries =
      configuration?.axes.flatMap((axis) =>
        axis.values.map((value) => [value.id.toLowerCase(), { axis, value }] as const)
      ) ?? []
    return new Map(entries)
  }, [configuration])
  const configuredOptionCodes = useMemo(
    () => new Set(configuration?.axes.map((axis) => axis.option_code) ?? []),
    [configuration]
  )
  const categoryCode =
    resolveVendorCategoryCode(
      {
        category: product.category,
        category_code: configuration?.category_code ?? product.category_code,
      },
      referenceData?.categories ?? []
    ) ?? ""
  const categoryTemplates = useMemo(
    () =>
      (referenceData?.templates ?? []).filter(
        (template) => template.category_code === categoryCode
      ),
    [categoryCode, referenceData]
  )
  const availableTemplates = categoryTemplates.filter(
    (template) => !configuredOptionCodes.has(template.option_code)
  )
  const selectedDefinition = optionByCode.get(newOptionCode) ?? null
  const selectedTemplate =
    categoryTemplates.find((template) => template.option_code === newOptionCode) ??
    null
  const matchingUnits = (referenceData?.units ?? []).filter(
    (unit) => unit.dimension_code === selectedDefinition?.dimension_code
  )
  const categoryName =
    referenceData?.categories.find((category) => category.code === categoryCode)
      ?.name ?? categoryCode
  const visibleMode = configuration?.variant_mode ?? product.variant_mode
  const variantPublicationStates =
    configuration?.variants.map((variant) => variant.is_active) ?? []
  const publicationState = getUniversalOptionPublicationState(
    product.is_active,
    configuration?.is_active,
    variantPublicationStates
  )
  const structuralEditsAllowed = canEditUniversalOptionStructure(
    product.is_active,
    configuration?.is_active,
    variantPublicationStates
  )
  const isPublished = publicationState === "published"
  const eligibleByVisibleState =
    visibleMode === "none" &&
    structuralEditsAllowed &&
    product.stock === 0

  const setUncertain = (message: string) => {
    verifiedPricingReady.current = false
    setPricingReadReady(false)
    setRequiresRefresh(true)
    setFeedback({
      tone: "info",
      message: `${message} The operation may have completed. Reload authoritative data before trying again.`,
    })
  }

  const reloadAuthoritativeData = async () => {
    if (pendingOperation || operationInFlight.current) return
    operationInFlight.current = true
    setPendingOperation("reload")
    setFeedback(null)
    try {
      const referenceResponse: unknown = await supabase.rpc("get_vendor_option_reference_data")
      if (!isReadEnvelope(referenceResponse)) {
        setUncertain("Authoritative reference data could not be reloaded.")
        return
      }
      const nextReference = parseReferenceRows(referenceResponse.data)
      if (!nextReference || !(await refreshConfiguration())) {
        setUncertain("Authoritative option data could not be reloaded.")
        return
      }
      setReferenceData(nextReference)
      setSelectedValues({})
      setEditingAxisId(null)
      setEditingValueId(null)
      setValueAxisId(null)
      setEditingStockId(null)
      setDeleteTarget(null)
      setRequiresRefresh(false)
      setFeedback({ tone: "success", message: "Authoritative option data reloaded." })
      router.refresh()
    } catch {
      setUncertain("Authoritative option data could not be reloaded.")
    } finally {
      operationInFlight.current = false
      setPendingOperation(null)
    }
  }

  const refreshConfiguration = async () => {
    const generation = ++readGeneration.current
    let configurationResponse: unknown, parentResponse: unknown
    try {
      ;[configurationResponse, parentResponse] = await Promise.all([
        supabase.rpc("get_vendor_product_option_configuration", {
          p_product_id: product.id,
        }),
        supabase.from("products")
          .select("id, vendor_id, price, stock, is_active, variant_mode, category_code")
          .eq("id", product.id).eq("vendor_id", product.vendor_id).maybeSingle(),
      ])
    } catch {
      if (generation !== readGeneration.current) return false
      verifiedPricingReady.current = false
      setPricingReadReady(false)
      setRequiresRefresh(true)
      setFeedback({
        tone: "error",
        message: "Authoritative product or option prices could not be refreshed. Reload before another change.",
      })
      return false
    }
    if (generation !== readGeneration.current) return false
    if (!isReadEnvelope(configurationResponse) || !isReadEnvelope(parentResponse)) {
      verifiedPricingReady.current = false
      setPricingReadReady(false)
      setRequiresRefresh(true)
      setFeedback({ tone: "error", message: "Authoritative product or option prices could not be verified. Reload before another change." })
      return false
    }
    const nextConfiguration = parseConfigurationRows(configurationResponse.data)
    const nextProduct = verifiedParentFromRead(parentResponse.data, verifiedProduct.current)
    if (!nextProduct || !configurationAgreesWithParent(nextConfiguration, nextProduct)) {
      verifiedPricingReady.current = false
      setPricingReadReady(false)
      setRequiresRefresh(true)
      setFeedback({ tone: "error", message: "Product and option configuration state did not agree. Reload before another change." })
      return false
    }
    const nextPriced = pricedConfigurationFromRows(nextConfiguration, configurationResponse.data)
    verifiedProduct.current = nextProduct
    if (nextPriced) verifiedPricing.current = nextPriced
    verifiedPricingReady.current = nextPriced !== null
    setProduct(nextProduct)
    setConfiguration(nextConfiguration)
    if (nextPriced) setPricedConfiguration(nextPriced)
    setPricingReadReady(nextPriced !== null)
    setSelectedValues({})
    setRequiresRefresh(false)
    if (!nextPriced) {
      setFeedback({ tone: "error", message: "Combination prices could not be verified. Structural options remain available; reload before editing prices." })
    }
    return true
  }

  useEffect(() => {
    if (!routePropsMounted.current) {
      routePropsMounted.current = true
      return
    }
    ++readGeneration.current
    verifiedPricingReady.current = false
    const routeEvent = ++routeEventGeneration.current
    const nextReference = parseReferenceRows(initialReferenceRows)
    const nextConfiguration = parseConfigurationRows(initialConfigurationRows)
    void Promise.resolve().then(() => {
      if (routeEvent !== routeEventGeneration.current) return
      setPricingReadReady(false)
      setRequiresRefresh(true)
      setReferenceData(nextReference)
      if (initialLoadFailed || !nextReference || !nextConfiguration) {
        setFeedback({ tone: "error", message: "New option data could not be verified. Reload authoritative data before editing prices." })
        return
      }
      void refreshConfiguration()
    })
    // Route evidence must supersede a pending read even when a price returns to
    // the previously verified value. The owned read establishes the baseline.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialProduct.price, initialProduct.stock, initialProduct.is_active,
    initialProduct.category_code, initialConfigurationRows, initialReferenceRows,
    initialLoadFailed])

  const runMutation = async (
    key: string,
    request: () => SupabaseRpcResponse,
    successOutcome: string | string[],
    successMessage: string,
    onSuccess?: () => void,
    onConflict?: () => void
  ) => {
    if (pendingOperation || operationInFlight.current || requiresRefresh) return false
    operationInFlight.current = true
    setPendingOperation(key)
    setFeedback(null)
    try {
      const { data, error } = await request()
      const result = parseOutcome(data)
      if (error || !result) {
        setUncertain("The server response could not be confirmed.")
        return false
      }
      const acceptedOutcomes = Array.isArray(successOutcome)
        ? successOutcome
        : [successOutcome]
      if (!acceptedOutcomes.includes(result.outcome)) {
        if (!outcomeMessages[result.outcome]) {
          setUncertain("The server returned an unsupported outcome.")
          return false
        }
        if (result.outcome === "conflict") {
          await refreshConfiguration()
          onConflict?.()
        }
        setFeedback({
          tone: "error",
          message: controlledMessage(
            result.outcome,
            "The server returned an unsupported response. Reload before retrying."
          ),
        })
        return false
      }
      if (!hasValidMutationIdentity(key, result)) {
        setUncertain("The successful response was incomplete.")
        return false
      }
      if (!(await refreshConfiguration())) {
        if (verifiedPricingReady.current) {
          onSuccess?.()
          setFeedback({ tone: "success", message: successMessage })
          return true
        }
        setRequiresRefresh(true)
        setFeedback({ tone: "info", message: `${successMessage} Current option data could not be verified. Reload before another change.` })
        return true
      }
      onSuccess?.()
      setFeedback({ tone: "success", message: successMessage })
      return true
    } catch {
      setUncertain("The request was interrupted.")
      return false
    } finally {
      operationInFlight.current = false
      setPendingOperation(null)
    }
  }

  const saveVariantPrice = async (
    variantId: string,
    desired: VendorPriceChoice,
    expected: VerifiedPriceOverride
  ): Promise<"saved" | "review" | "rejected"> => {
    const currentProduct = verifiedProduct.current
    const currentConfiguration = verifiedPricing.current
    const currentVariant = currentConfiguration?.variants.find((variant) => variant.id === variantId)
    const publication = currentConfiguration && getUniversalOptionPublicationState(
      currentProduct.is_active, currentConfiguration.is_active,
      currentConfiguration.variants.map((variant) => variant.is_active)
    )
    if (!priceWritesEnabledRef.current || pendingOperation || operationInFlight.current || requiresRefresh ||
        !verifiedPricingReady.current || !currentConfiguration || !currentVariant ||
        currentProduct.variant_mode !== "options" || currentProduct.stock !== 0 ||
        !hasResolvableCombinationIdentities(currentConfiguration) ||
        !configurationAgreesWithParent(currentConfiguration, currentProduct) ||
        (publication !== "draft" && publication !== "published")) return "rejected"
    if (!expected || expected.valid !== true ||
        (expected.price !== null && vendorPriceToRpcNumeric(expected.price) === null)) return "rejected"
    const latestOverride = parseStoredPriceOverride(currentVariant)
    if (!latestOverride.valid) return "rejected"
    if (latestOverride.price?.kobo !== expected.price?.kobo) {
      setFeedback({ tone: "error", message: "Stored price changed while this draft was open. Review the latest verified price before saving." })
      return "review"
    }
    operationInFlight.current = true
    setPendingOperation(`price:${variantId}`)
    setFeedback(null)
    try {
      if (!priceWritesEnabledRef.current) return "rejected"
      const result = await updateVendorVariantPrice(supabase, variantId, expected, desired)
      if (result.status === "confirmed") {
        const confirmed = {
          ...currentConfiguration,
          variants: currentConfiguration.variants.map((variant) => variant.id === variantId
            ? { ...variant, price_override: result.priceOverride } : variant),
        }
        verifiedPricing.current = confirmed
        setPricedConfiguration(confirmed)
        verifiedPricingReady.current = false
        setPricingReadReady(false)
        await refreshConfiguration()
        setFeedback(verifiedPricingReady.current
          ? { tone: "success", message: result.outcome === "no_change" ? "Price is unchanged." : "Combination price saved." }
          : { tone: "info", message: "Price save was confirmed, but current product and option prices could not be verified. Reload before another price save." })
        return "saved"
      }
      if (result.status === "conflict" || result.status === "uncertain") {
        verifiedPricingReady.current = false
        setPricingReadReady(false)
        await refreshConfiguration()
        setFeedback({
          tone: result.status === "conflict" ? "error" : "info",
          message: result.status === "conflict"
            ? verifiedPricingReady.current
              ? "Price changed elsewhere. Review the latest stored price and your retained draft before saving again."
              : "Price changed elsewhere, but the current price could not be verified. Reload before saving."
            : verifiedPricingReady.current
              ? "The price save outcome is uncertain. Review the verified price and your retained draft before deciding to save again."
              : "The price save outcome is uncertain and the current price could not be verified. Reload before saving.",
        })
        return "review"
      }
      setFeedback({ tone: "error", message: result.message })
      return "rejected"
    } catch {
      verifiedPricingReady.current = false
      setPricingReadReady(false)
      setFeedback({ tone: "info", message: "The price outcome is uncertain. Reload stored prices before saving again." })
      return "review"
    } finally {
      operationInFlight.current = false
      setPendingOperation(null)
    }
  }

  const configureOptions = async () => {
    if (
      !eligibleByVisibleState ||
      !structuralEditsAllowed ||
      !configurationConfirmed ||
      !categoryCode ||
      pendingOperation || operationInFlight.current ||
      requiresRefresh
    ) {
      return
    }
    operationInFlight.current = true
    setPendingOperation("configure")
    setFeedback(null)
    try {
      const { data, error } = await supabase.rpc(
        "configure_vendor_product_options",
        { p_product_id: product.id, p_category_code: categoryCode }
      )
      const result = parseOutcome(data)
      if (error || !result) {
        setUncertain("The configuration response could not be confirmed.")
      } else if (
        result.outcome === "configured" &&
        isUuid(result.row.configured_product_id) &&
        result.row.configured_product_id === product.id &&
        result.row.configured_variant_mode === "options"
      ) {
        setFeedback({
          tone: "success",
          message: "Universal options configured. Loading the draft workspace…",
        })
        router.refresh()
      } else if (outcomeMessages[result.outcome]) {
        setFeedback({
          tone: "error",
          message: controlledMessage(
            result.outcome,
            "The server returned an unsupported configuration response."
          ),
        })
      } else {
        setUncertain("The server returned an unsupported configuration outcome.")
      }
    } catch {
      setUncertain("The configuration request was interrupted.")
    } finally {
      operationInFlight.current = false
      setPendingOperation(null)
    }
  }

  const chooseNewOption = (optionCode: string) => {
    if (!structuralEditsAllowed) return
    const definition = optionByCode.get(optionCode)
    const template = categoryTemplates.find(
      (candidate) => candidate.option_code === optionCode
    )
    setNewOptionCode(optionCode)
    setAxisDisplayName(definition?.name ?? "")
    setAxisPosition(String((configuration?.axes.length ?? 0) + 1))
    setAxisUnitCode(template?.default_unit_code ?? "")
    setAxisSizeSystemCode(template?.default_size_system_code ?? "")
  }

  const addAxis = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!structuralEditsAllowed) return
    const displayName = axisDisplayName.trim()
    const position = parseWholeNumber(axisPosition, 32767)
    if (
      !selectedDefinition ||
      !selectedTemplate ||
      !displayName ||
      Array.from(displayName).length > MAX_LABEL_LENGTH ||
      position === null ||
      position < 1 ||
      (selectedDefinition.requires_unit && !axisUnitCode) ||
      (selectedDefinition.requires_size_system && !axisSizeSystemCode)
    ) {
      setFeedback({
        tone: "error",
        message: "Complete the approved option, label, position, and metadata.",
      })
      return
    }
    await runMutation(
      "axis:add",
      () =>
        supabase.rpc("add_vendor_product_option_axis", {
          p_product_id: product.id,
          p_option_code: selectedDefinition.code,
          p_display_name: displayName,
          p_position: position,
          p_unit_code: selectedDefinition.requires_unit ? axisUnitCode : null,
          p_size_system_code: selectedDefinition.requires_size_system
            ? axisSizeSystemCode
            : null,
        }),
      "created",
      "Option axis added.",
      () => {
        setNewOptionCode("")
        setAxisDisplayName("")
        setAxisUnitCode("")
        setAxisSizeSystemCode("")
      }
    )
  }

  const beginAxisEdit = (axis: VendorProductOptionAxis) => {
    if (!structuralEditsAllowed) return
    setEditingAxisId(axis.id)
    setEditAxisDisplayName(axis.display_name)
    setEditAxisPosition(String(axis.position))
    setEditAxisUnitCode(axis.unit_code ?? "")
    setEditAxisSizeSystemCode(axis.size_system_code ?? "")
    setFeedback(null)
  }

  const updateAxis = async (axis: VendorProductOptionAxis) => {
    if (!structuralEditsAllowed) return
    const definition = optionByCode.get(axis.option_code)
    const displayName = editAxisDisplayName.trim()
    const position = parseWholeNumber(editAxisPosition, 32767)
    if (
      !definition ||
      !displayName ||
      Array.from(displayName).length > MAX_LABEL_LENGTH ||
      position === null ||
      position < 1 ||
      (definition.requires_unit && !editAxisUnitCode) ||
      (definition.requires_size_system && !editAxisSizeSystemCode)
    ) {
      setFeedback({ tone: "error", message: "Complete the axis details." })
      return
    }
    await runMutation(
      `axis:update:${axis.id}`,
      () =>
        supabase.rpc("update_vendor_product_option_axis", {
          p_axis_id: axis.id,
          p_display_name: displayName,
          p_position: position,
          p_unit_code: definition.requires_unit ? editAxisUnitCode : null,
          p_size_system_code: definition.requires_size_system
            ? editAxisSizeSystemCode
            : null,
        }),
      "updated",
      "Option axis updated.",
      () => setEditingAxisId(null)
    )
  }

  const beginValueForm = (
    axis: VendorProductOptionAxis,
    value?: VendorProductOptionValue
  ) => {
    if (!structuralEditsAllowed) return
    setValueAxisId(axis.id)
    setEditingValueId(value?.id ?? null)
    setValueLabel(value?.display_label ?? "")
    setValueNumeric(value?.numeric_value === null || value?.numeric_value === undefined
      ? ""
      : String(value.numeric_value))
    setValueSwatch(value?.swatch_hex ?? "")
    setValueSortOrder(String(value?.sort_order ?? axis.values.length))
    setFeedback(null)
  }

  const saveValue = async (
    event: React.FormEvent<HTMLFormElement>,
    axis: VendorProductOptionAxis
  ) => {
    event.preventDefault()
    if (!structuralEditsAllowed) return
    const definition = optionByCode.get(axis.option_code)
    const label = valueLabel.trim()
    const sortOrder = parseWholeNumber(valueSortOrder)
    const numericValue = valueNumeric.trim() ? Number(valueNumeric) : null
    const swatch = valueSwatch.trim() ? valueSwatch.trim().toUpperCase() : null
    if (
      !definition ||
      !label ||
      Array.from(label).length > MAX_LABEL_LENGTH ||
      sortOrder === null ||
      (definition.value_kind === "measurement" &&
        (numericValue === null || !Number.isFinite(numericValue) || numericValue <= 0)) ||
      (definition.value_kind !== "measurement" && numericValue !== null) ||
      (definition.value_kind === "colour" &&
        swatch !== null &&
        !HEX_COLOUR_PATTERN.test(swatch)) ||
      (definition.value_kind !== "colour" && swatch !== null)
    ) {
      setFeedback({
        tone: "error",
        message: "Complete the value using the option's approved value format.",
      })
      return
    }
    const editingId = editingValueId
    await runMutation(
      editingId ? `value:update:${editingId}` : `value:add:${axis.id}`,
      () =>
        editingId
          ? supabase.rpc("update_vendor_product_option_value", {
              p_value_id: editingId,
              p_display_label: label,
              p_numeric_value: numericValue,
              p_swatch_hex: swatch,
              p_sort_order: sortOrder,
            })
          : supabase.rpc("add_vendor_product_option_value", {
              p_axis_id: axis.id,
              p_display_label: label,
              p_numeric_value: numericValue,
              p_swatch_hex: swatch,
              p_sort_order: sortOrder,
            }),
      editingId ? "updated" : "created",
      editingId ? "Option value updated." : "Option value added.",
      () => {
        setValueAxisId(null)
        setEditingValueId(null)
        setValueLabel("")
        setValueNumeric("")
        setValueSwatch("")
      }
    )
  }

  const createVariant = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!structuralEditsAllowed) return
    const axes = configuration?.axes ?? []
    const selectedIds = axes.map((axis) => selectedValues[axis.id]).filter(Boolean)
    const stock = parseWholeNumber(variantStock)
    if (
      axes.length === 0 ||
      selectedIds.length !== axes.length ||
      new Set(selectedIds).size !== selectedIds.length ||
      stock === null
    ) {
      setFeedback({
        tone: "error",
        message: "Choose exactly one available value for every axis and enter valid stock.",
      })
      return
    }
    await runMutation(
      "variant:create",
      () =>
        supabase.rpc("create_vendor_product_option_variant", {
          p_product_id: product.id,
          p_value_ids: selectedIds,
          p_stock: stock,
        }),
      "created",
      "Draft option combination created.",
      () => {
        setSelectedValues({})
        setVariantStock("0")
      }
    )
  }

  const saveVariantStock = async (variant: VendorProductOptionVariant) => {
    const stock = parseWholeNumber(stockDraft)
    if (stock === null) {
      setFeedback({
        tone: "error",
        message: "Enter a whole stock quantity from 0 to 2147483647.",
      })
      return
    }
    await runMutation(
      `variant:stock:${variant.id}`,
      () =>
        supabase.rpc("update_vendor_product_variant_stock", {
          p_variant_id: variant.id,
          p_stock: stock,
          p_expected_stock_version: variant.stock_version,
        }),
      ["updated", "no_change"],
      "Variant stock updated.",
      () => setEditingStockId(null),
      () => {
        setEditingStockId(null)
        setStockDraft("")
      }
    )
  }

  const confirmDelete = async () => {
    if (!structuralEditsAllowed || !deleteTarget) return
    if (deleteTarget.kind === "axis") {
      await runMutation(
        `axis:delete:${deleteTarget.id}`,
        () =>
          supabase.rpc("delete_vendor_product_option_axis", {
            p_axis_id: deleteTarget.id,
          }),
        "deleted",
        "Option axis deleted.",
        () => setDeleteTarget(null)
      )
      return
    }
    if (deleteTarget.kind === "value") {
      await runMutation(
        `value:delete:${deleteTarget.id}`,
        () =>
          supabase.rpc("delete_vendor_product_option_value", {
            p_value_id: deleteTarget.id,
          }),
        "deleted",
        "Option value deleted.",
        () => setDeleteTarget(null)
      )
      return
    }
    const variant = deleteTarget.variant
    await runMutation(
      `variant:delete:${variant.id}`,
      () =>
        supabase.rpc("delete_vendor_product_variant", {
          p_variant_id: variant.id,
          p_expected_stock_version: variant.stock_version,
        }),
      "deleted",
      "Draft option combination deleted.",
      () => setDeleteTarget(null)
    )
  }

  const variantLabel = (variant: VendorProductOptionVariant) =>
    variant.selected_value_ids
      .flatMap((valueId) => {
        const selectedValue = valueById.get(valueId.toLowerCase())
        return selectedValue ? [selectedValue] : []
      })
      .sort((left, right) => left.axis.position - right.axis.position)
      .map(({ value }) => value.display_label)
      .join(" · ")

  if (visibleMode !== "none" && visibleMode !== "options") return null

  return (
    <section className="max-w-5xl space-y-6 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold text-zinc-900">
            Universal product options
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-zinc-600">
            Configure up to three approved option axes and create only the draft
            combinations you actually sell. Publication state is read-only here,
            and customer variant purchasing remains unavailable.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={reloadAuthoritativeData}
          disabled={Boolean(pendingOperation)}
          className="rounded-lg border-zinc-200"
        >
          {pendingOperation === "reload" ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <RefreshCw className="size-4" />
          )}
          Reload data
        </Button>
      </div>

      {feedback ? (
        <p
          role={feedback.tone === "error" ? "alert" : "status"}
          aria-live="polite"
          className={cn(
            "rounded-lg border px-3 py-2 text-sm",
            feedbackClass(feedback.tone)
          )}
        >
          {feedback.message}
        </p>
      ) : null}

      {!referenceData || !configuration ? (
        <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-sm text-zinc-600">
          Option management is locked until authoritative data loads successfully.
        </div>
      ) : visibleMode === "none" ? (
        <div className="space-y-5">
          <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4">
            <p className="font-medium text-zinc-900">1. Configure category</p>
            <ul className="mt-2 space-y-1 text-sm text-zinc-600">
              <li>• Product must be inactive with zero parent stock.</li>
              <li>• Existing variants and order history make conversion ineligible.</li>
              <li>• Configuration is permanent through the current vendor workflow.</li>
            </ul>
            {!eligibleByVisibleState ? (
              <p className="mt-3 text-sm font-medium text-amber-800">
                This product is not visibly eligible. Make it an inactive,
                zero-stock ordinary draft before requesting configuration.
              </p>
            ) : null}
          </div>

          <div>
            <span className="mb-2 block text-sm font-medium text-zinc-700">
              Product category
            </span>
            <div className="flex min-h-11 items-center rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-700">
              {categoryCode ? categoryName : product.category ?? "Unclassified"}
            </div>
            {!categoryCode ? (
              <p className="mt-2 text-sm text-amber-800">
                Select and save an active catalogue category in Product Details before configuring universal options.
              </p>
            ) : null}
          </div>

          <div className="rounded-lg border border-zinc-200 p-4">
            <p className="text-sm font-medium text-zinc-900">
              Approved options for {categoryName}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {categoryTemplates.map((template) => (
                <span
                  key={template.option_code}
                  className="rounded-full bg-zinc-100 px-3 py-1 text-xs font-medium text-zinc-700"
                >
                  {optionByCode.get(template.option_code)?.name ??
                    template.option_code}
                </span>
              ))}
              {categoryTemplates.length === 0 ? (
                <span className="text-sm text-zinc-500">
                  No approved option templates are available for this category.
                </span>
              ) : null}
            </div>
          </div>

          <label className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <input
              type="checkbox"
              checked={configurationConfirmed}
              onChange={(event) => setConfigurationConfirmed(event.target.checked)}
              disabled={!eligibleByVisibleState || Boolean(pendingOperation)}
              className="mt-0.5 size-4 rounded border-amber-300"
            />
            <span>
              I understand this creates a draft-only universal option product and
              does not publish it for customer purchase.
            </span>
          </label>

          <Button
            type="button"
            onClick={configureOptions}
            disabled={
              !eligibleByVisibleState ||
              !configurationConfirmed ||
              !categoryCode ||
              requiresRefresh ||
              Boolean(pendingOperation)
            }
            className="h-11 rounded-lg bg-amber-500 px-5 font-semibold text-zinc-900 hover:bg-amber-400"
          >
            {pendingOperation === "configure" ? (
              <Loader2 className="size-4 animate-spin" />
            ) : null}
            Configure universal options
          </Button>
        </div>
      ) : (
        <div className="space-y-8">
          <div className="grid gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 sm:grid-cols-3">
            <div>
              <p className="text-xs font-medium uppercase text-amber-700">Category</p>
              <p className="mt-1 font-semibold text-zinc-900">{categoryName}</p>
            </div>
            <div>
              <p className="text-xs font-medium uppercase text-amber-700">Status</p>
              <p className="mt-1 font-semibold text-zinc-900">
                {publicationState === "published"
                  ? "Published"
                  : publicationState === "draft"
                    ? "Draft"
                    : "State unavailable"}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium uppercase text-amber-700">Limits</p>
              <p className="mt-1 font-semibold text-zinc-900">
                {configuration.axes.length}/3 axes · {configuration.variants.length}/100 combinations
              </p>
            </div>
          </div>

          {!structuralEditsAllowed ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              {isPublished
                ? "Unpublish this product before changing option axes, values, assignments, or combinations. Published combination stock can still be updated below."
                : "Publication state could not be confirmed. Structural changes are locked until authoritative state is reloaded."}
            </p>
          ) : null}

          <div className="space-y-4">
            <div>
              <h3 className="text-lg font-semibold text-zinc-900">2. Add option axes</h3>
              <p className="mt-1 text-sm text-zinc-600">
                Choose from the category&apos;s curated option definitions. Measurement
                units and size systems are explicit; no conversion is performed.
              </p>
            </div>

            {structuralEditsAllowed &&
            configuration.axes.length < 3 &&
            availableTemplates.length > 0 ? (
              <form onSubmit={addAxis} className="grid gap-3 rounded-lg border border-zinc-200 p-4 sm:grid-cols-2 lg:grid-cols-3">
                <label>
                  <span className="mb-1 block text-xs font-medium text-zinc-600">Approved option</span>
                  <select
                    value={newOptionCode}
                    onChange={(event) => chooseNewOption(event.target.value)}
                    disabled={Boolean(pendingOperation)}
                    className="h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm"
                    required
                  >
                    <option value="">Choose an option</option>
                    {availableTemplates.map((template) => (
                      <option key={template.option_code} value={template.option_code}>
                        {optionByCode.get(template.option_code)?.name ?? template.option_code}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span className="mb-1 block text-xs font-medium text-zinc-600">Display name</span>
                  <Input value={axisDisplayName} maxLength={80} onChange={(event) => setAxisDisplayName(event.target.value)} required />
                </label>
                <label>
                  <span className="mb-1 block text-xs font-medium text-zinc-600">Position</span>
                  <Input type="number" min={1} max={3} value={axisPosition} onChange={(event) => setAxisPosition(event.target.value)} required />
                </label>
                {selectedDefinition?.requires_unit ? (
                  <label>
                    <span className="mb-1 block text-xs font-medium text-zinc-600">Measurement unit</span>
                    <select value={axisUnitCode} onChange={(event) => setAxisUnitCode(event.target.value)} className="h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm" required>
                      <option value="">Choose a unit</option>
                      {matchingUnits.map((unit) => (
                        <option key={unit.code} value={unit.code}>{unit.name} ({unit.symbol})</option>
                      ))}
                    </select>
                  </label>
                ) : null}
                {selectedDefinition?.requires_size_system ? (
                  <label>
                    <span className="mb-1 block text-xs font-medium text-zinc-600">Size system</span>
                    <select value={axisSizeSystemCode} onChange={(event) => setAxisSizeSystemCode(event.target.value)} className="h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm" required>
                      <option value="">Choose a size system</option>
                      {referenceData.size_systems.map((system) => (
                        <option key={system.code} value={system.code}>{system.name}</option>
                      ))}
                    </select>
                  </label>
                ) : null}
                <div className="flex items-end">
                  <Button type="submit" disabled={Boolean(pendingOperation) || requiresRefresh} className="h-10 w-full rounded-lg bg-zinc-900 text-white hover:bg-zinc-700">
                    {pendingOperation === "axis:add" ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
                    Add axis
                  </Button>
                </div>
              </form>
            ) : (
              <p className="rounded-lg bg-zinc-50 p-3 text-sm text-zinc-600">
                {!structuralEditsAllowed
                  ? "Option-axis changes are unavailable while structural editing is locked."
                  : configuration.axes.length >= 3
                    ? "This product has the maximum three option axes."
                    : "All approved category options are already configured."}
              </p>
            )}

            <div className="space-y-4">
              {configuration.axes.map((axis) => {
                const definition = optionByCode.get(axis.option_code)
                const unit = axis.unit_code ? unitByCode.get(axis.unit_code) : null
                const isEditingAxis = editingAxisId === axis.id
                const isEditingValue = valueAxisId === axis.id
                return (
                  <article key={axis.id} className="rounded-xl border border-zinc-200 p-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <h4 className="font-semibold text-zinc-900">{axis.display_name}</h4>
                        <p className="text-xs text-zinc-500">
                          {definition?.name ?? axis.option_code}
                          {unit ? ` · ${unit.name} (${unit.symbol})` : ""}
                          {axis.size_system_code ? ` · ${referenceData.size_systems.find((item) => item.code === axis.size_system_code)?.name ?? axis.size_system_code}` : ""}
                        </p>
                      </div>
                      {structuralEditsAllowed ? (
                        <div className="flex gap-2">
                        <Button type="button" size="sm" variant="outline" onClick={() => beginAxisEdit(axis)} disabled={Boolean(pendingOperation)} className="rounded-lg border-zinc-200">
                          <Pencil className="size-3.5" /> Edit
                        </Button>
                        <Button type="button" size="sm" variant="outline" onClick={() => setDeleteTarget({ kind: "axis", id: axis.id, label: axis.display_name })} disabled={Boolean(pendingOperation)} className="rounded-lg border-red-200 text-red-600 hover:bg-red-50">
                          <Trash2 className="size-3.5" /> Delete
                        </Button>
                        </div>
                      ) : null}
                    </div>

                    {structuralEditsAllowed && isEditingAxis ? (
                      <div className="mt-4 grid gap-3 rounded-lg bg-zinc-50 p-3 sm:grid-cols-2 lg:grid-cols-3">
                        <label>
                          <span className="mb-1 block text-xs font-medium text-zinc-600">Display name</span>
                          <Input value={editAxisDisplayName} maxLength={80} onChange={(event) => setEditAxisDisplayName(event.target.value)} />
                        </label>
                        <label>
                          <span className="mb-1 block text-xs font-medium text-zinc-600">Position</span>
                          <Input type="number" min={1} max={3} value={editAxisPosition} onChange={(event) => setEditAxisPosition(event.target.value)} />
                        </label>
                        {definition?.requires_unit ? (
                          <label>
                            <span className="mb-1 block text-xs font-medium text-zinc-600">Unit</span>
                            <select value={editAxisUnitCode} onChange={(event) => setEditAxisUnitCode(event.target.value)} className="h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm">
                              {(referenceData.units.filter((item) => item.dimension_code === definition.dimension_code)).map((item) => (
                                <option key={item.code} value={item.code}>{item.name} ({item.symbol})</option>
                              ))}
                            </select>
                          </label>
                        ) : null}
                        {definition?.requires_size_system ? (
                          <label>
                            <span className="mb-1 block text-xs font-medium text-zinc-600">Size system</span>
                            <select value={editAxisSizeSystemCode} onChange={(event) => setEditAxisSizeSystemCode(event.target.value)} className="h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm">
                              {referenceData.size_systems.map((item) => (
                                <option key={item.code} value={item.code}>{item.name}</option>
                              ))}
                            </select>
                          </label>
                        ) : null}
                        <div className="flex items-end gap-2">
                          <Button type="button" size="sm" onClick={() => updateAxis(axis)} disabled={Boolean(pendingOperation) || requiresRefresh} className="rounded-lg bg-zinc-900 text-white">Save axis</Button>
                          <Button type="button" size="sm" variant="outline" onClick={() => setEditingAxisId(null)} className="rounded-lg border-zinc-200">Cancel</Button>
                        </div>
                      </div>
                    ) : null}

                    <div className="mt-5 flex items-center justify-between">
                      <p className="text-sm font-medium text-zinc-900">Available values</p>
                      {structuralEditsAllowed ? (
                        <Button type="button" size="sm" variant="outline" onClick={() => beginValueForm(axis)} disabled={Boolean(pendingOperation)} className="rounded-lg border-zinc-200">
                          <Plus className="size-3.5" /> Add value
                        </Button>
                      ) : null}
                    </div>

                    {structuralEditsAllowed && isEditingValue ? (
                      <form onSubmit={(event) => saveValue(event, axis)} className="mt-3 grid gap-3 rounded-lg bg-zinc-50 p-3 sm:grid-cols-2 lg:grid-cols-4">
                        <label>
                          <span className="mb-1 block text-xs font-medium text-zinc-600">Display label</span>
                          <Input value={valueLabel} maxLength={80} onChange={(event) => setValueLabel(event.target.value)} required />
                        </label>
                        {definition?.value_kind === "measurement" ? (
                          <label>
                            <span className="mb-1 block text-xs font-medium text-zinc-600">Numeric value</span>
                            <Input type="number" min="0.000001" step="any" value={valueNumeric} onChange={(event) => setValueNumeric(event.target.value)} required />
                          </label>
                        ) : null}
                        {definition?.value_kind === "colour" ? (
                          <label>
                            <span className="mb-1 block text-xs font-medium text-zinc-600">Colour swatch (optional)</span>
                            <Input placeholder="#112233" pattern="#[0-9A-Fa-f]{6}" value={valueSwatch} onChange={(event) => setValueSwatch(event.target.value)} />
                          </label>
                        ) : null}
                        <label>
                          <span className="mb-1 block text-xs font-medium text-zinc-600">Display order</span>
                          <Input type="number" min={0} value={valueSortOrder} onChange={(event) => setValueSortOrder(event.target.value)} required />
                        </label>
                        <div className="flex items-end gap-2">
                          <Button type="submit" size="sm" disabled={Boolean(pendingOperation) || requiresRefresh} className="rounded-lg bg-zinc-900 text-white">{editingValueId ? "Save value" : "Add value"}</Button>
                          <Button type="button" size="sm" variant="outline" onClick={() => { setValueAxisId(null); setEditingValueId(null) }} className="rounded-lg border-zinc-200">Cancel</Button>
                        </div>
                      </form>
                    ) : null}

                    {axis.values.length === 0 ? (
                      <p className="mt-3 rounded-lg bg-zinc-50 p-3 text-sm text-zinc-500">No values yet.</p>
                    ) : (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {axis.values.map((value) => (
                          <div key={value.id} className="inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-white py-1 pl-2.5 pr-1">
                            {value.swatch_hex ? <span className="size-4 rounded-full border border-zinc-200" style={{ backgroundColor: value.swatch_hex }} aria-hidden="true" /> : null}
                            <span className="text-sm text-zinc-800">{value.display_label}</span>
                            {value.numeric_value !== null && unit ? <span className="text-xs text-zinc-500">{value.numeric_value} {unit.symbol}</span> : null}
                            {structuralEditsAllowed ? (
                              <>
                                <button type="button" onClick={() => beginValueForm(axis, value)} disabled={Boolean(pendingOperation)} aria-label={`Edit ${value.display_label}`} className="inline-flex size-7 items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-100"><Pencil className="size-3.5" /></button>
                                <button type="button" onClick={() => setDeleteTarget({ kind: "value", id: value.id, label: value.display_label })} disabled={Boolean(pendingOperation)} aria-label={`Delete ${value.display_label}`} className="inline-flex size-7 items-center justify-center rounded-full text-red-500 hover:bg-red-50"><Trash2 className="size-3.5" /></button>
                              </>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    )}
                  </article>
                )
              })}
            </div>
          </div>

          <div className="space-y-4 border-t border-zinc-200 pt-6">
            <div>
              <h3 className="text-lg font-semibold text-zinc-900">3. Create actual combinations</h3>
              <p className="mt-1 text-sm text-zinc-600">Choose exactly one existing value from every axis. Combinations are never generated automatically.</p>
            </div>
            {!structuralEditsAllowed ? (
              <p className="rounded-lg bg-zinc-50 p-4 text-sm text-zinc-600">
                {isPublished
                  ? "Unpublish this product before creating new combinations."
                  : "Publication state could not be confirmed. Combination creation remains locked until authoritative state is reloaded."}
              </p>
            ) : configuration.axes.length === 0 || configuration.axes.some((axis) => axis.values.length === 0) ? (
              <p className="rounded-lg bg-zinc-50 p-4 text-sm text-zinc-600">Add at least one value to every configured axis before creating a combination.</p>
            ) : configuration.variants.length >= 100 ? (
              <p className="rounded-lg bg-amber-50 p-4 text-sm text-amber-800">This product has reached the 100-combination limit.</p>
            ) : (
              <form onSubmit={createVariant} className="grid gap-3 rounded-lg border border-zinc-200 p-4 sm:grid-cols-2 lg:grid-cols-4">
                {configuration.axes.map((axis) => (
                  <label key={axis.id}>
                    <span className="mb-1 block text-xs font-medium text-zinc-600">{axis.display_name}</span>
                    <select value={selectedValues[axis.id] ?? ""} onChange={(event) => setSelectedValues((current) => ({ ...current, [axis.id]: event.target.value }))} className="h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm" required>
                      <option value="">Choose a value</option>
                      {axis.values.map((value) => <option key={value.id} value={value.id}>{value.display_label}</option>)}
                    </select>
                  </label>
                ))}
                <label>
                  <span className="mb-1 block text-xs font-medium text-zinc-600">Initial stock</span>
                  <Input type="number" min={0} max={MAX_POSTGRES_INTEGER} value={variantStock} onChange={(event) => setVariantStock(event.target.value)} required />
                </label>
                <div className="flex items-end">
                  <Button type="submit" disabled={Boolean(pendingOperation) || requiresRefresh} className="h-10 w-full rounded-lg bg-amber-500 font-semibold text-zinc-900 hover:bg-amber-400">Create combination</Button>
                </div>
              </form>
            )}
          </div>

          <div className="space-y-4 border-t border-zinc-200 pt-6">
            <div>
              <h3 className="text-lg font-semibold text-zinc-900">4. Manage combination inventory</h3>
              <p className="mt-1 text-sm text-zinc-600">Stock updates use optimistic version checks and remain available for draft and published products.</p>
            </div>
            {!pricingReadReady && (
              <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                Current combination prices are unavailable. Any shown amount is the last verified price. Reload data before editing a price.
              </p>
            )}
            {configuration.variants.length === 0 ? (
              <p className="rounded-lg bg-zinc-50 p-4 text-sm text-zinc-600">No explicit combinations yet.</p>
            ) : (
              <div className="grid gap-3 lg:grid-cols-2">
                {configuration.variants.map((variant) => {
                  const label = variantLabel(variant) || "Unresolved combination"
                  const editingStock = editingStockId === variant.id
                  const pricedVariant = pricedConfiguration?.variants.find((item) => item.id === variant.id)
                  return (
                    <article key={variant.id} className="rounded-xl border border-zinc-200 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h4 className="font-semibold text-zinc-900">{label}</h4>
                          <p className="mt-1 text-xs text-zinc-500">{variant.is_active ? "Published" : "Draft"} · ID {variant.id.slice(0, 8)} · version {variant.stock_version}</p>
                        </div>
                        <span className={cn("rounded-full px-2 py-1 text-xs font-medium", variant.is_active ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800")}>{variant.is_active ? "Active" : "Inactive"}</span>
                      </div>
                      {editingStock ? (
                        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                          <Input type="number" min={0} max={MAX_POSTGRES_INTEGER} value={stockDraft} onChange={(event) => setStockDraft(event.target.value)} aria-label={`Stock for ${label}`} />
                          <Button type="button" size="sm" onClick={() => saveVariantStock(variant)} disabled={Boolean(pendingOperation) || requiresRefresh} className="rounded-lg bg-zinc-900 text-white">Save stock</Button>
                          <Button type="button" size="sm" variant="outline" onClick={() => setEditingStockId(null)} className="rounded-lg border-zinc-200">Cancel</Button>
                        </div>
                      ) : (
                        <div className="mt-4 flex flex-wrap items-center gap-2">
                          <span className="mr-auto text-sm font-medium text-zinc-700">Stock: {variant.stock}</span>
                          <Button type="button" size="sm" variant="outline" onClick={() => { setEditingStockId(variant.id); setStockDraft(String(variant.stock)) }} disabled={Boolean(pendingOperation)} className="rounded-lg border-zinc-200"><Pencil className="size-3.5" /> Edit stock</Button>
                          {structuralEditsAllowed ? (
                            <Button type="button" size="sm" variant="outline" onClick={() => setDeleteTarget({ kind: "variant", variant, label })} disabled={Boolean(pendingOperation)} className="rounded-lg border-red-200 text-red-600 hover:bg-red-50"><Trash2 className="size-3.5" /> Delete</Button>
                          ) : null}
                        </div>
                      )}
                      {pricedVariant ? (
                        <div className="mt-4">
                          <VariantPriceEditor
                            variantId={variant.id}
                            parentPrice={product.price}
                            priceOverride={pricedVariant.price_override}
                            baselineReady={pricingReadReady && !requiresRefresh}
                            disabled={!pricingReadReady || requiresRefresh || Boolean(pendingOperation) ||
                              product.stock !== 0 || publicationState === "unavailable"}
                            pending={pendingOperation === `price:${variant.id}`}
                            priceWritesEnabled={priceWritesEnabled}
                            onSave={(choice, expected) => saveVariantPrice(variant.id, choice, expected)}
                          />
                        </div>
                      ) : (
                        <p className="mt-4 text-sm text-amber-800">Selling price unavailable. Reload data before editing.</p>
                      )}
                    </article>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}

      <Dialog open={structuralEditsAllowed && Boolean(deleteTarget)} onOpenChange={(open) => { if (!open && !pendingOperation) setDeleteTarget(null) }}>
        <DialogContent className="bg-white shadow-2xl">
          <DialogHeader>
            <DialogTitle>Delete {deleteTarget?.kind ?? "item"}?</DialogTitle>
            <DialogDescription>
              {deleteTarget?.kind === "axis"
                ? `Delete ${deleteTarget.label}? Axes with dependent values or combinations may be protected.`
                : deleteTarget?.kind === "value"
                  ? `Delete ${deleteTarget.label}? Values used by combinations are protected.`
                  : `Delete the draft combination ${deleteTarget?.label ?? ""}? Historical references remain protected.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="bg-white">
            <Button type="button" variant="outline" onClick={() => setDeleteTarget(null)} disabled={Boolean(pendingOperation)} className="rounded-lg border-zinc-200">Cancel</Button>
            <Button type="button" onClick={confirmDelete} disabled={Boolean(pendingOperation) || requiresRefresh} className="rounded-lg bg-red-600 text-white hover:bg-red-700">
              {pendingOperation?.includes(":delete:") ? <Loader2 className="size-4 animate-spin" /> : null}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}
