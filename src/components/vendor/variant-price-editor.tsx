"use client"

import { useLayoutEffect, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { formatNaira } from "@/lib/utils"
import {
  parseVendorPriceChoice,
  parseStoredPriceOverride,
  resolveVendorCombinationPrice,
  type VerifiedPriceOverride,
  type VendorPriceChoice,
} from "@/lib/vendor/variant-pricing"

interface VariantPriceEditorProps {
  variantId: string
  parentPrice: number
  priceOverride: number | null
  disabled: boolean
  baselineReady: boolean
  pending: boolean
  priceWritesEnabled?: boolean
  onSave: (choice: VendorPriceChoice, expected: VerifiedPriceOverride) => Promise<"saved" | "review" | "rejected">
}

export function VariantPriceEditor({
  variantId,
  parentPrice,
  priceOverride,
  disabled,
  baselineReady,
  pending,
  priceWritesEnabled = false,
  onSave,
}: VariantPriceEditorProps) {
  const [editing, setEditing] = useState(false)
  const [mode, setMode] = useState<"inherit" | "custom">("inherit")
  const [customText, setCustomText] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [editingBaseline, setEditingBaseline] = useState<VerifiedPriceOverride | null>(null)
  const [reviewRequired, setReviewRequired] = useState(false)
  const saveInFlight = useRef(false)
  const priceWritesEnabledRef = useRef(priceWritesEnabled)
  useLayoutEffect(() => { priceWritesEnabledRef.current = priceWritesEnabled }, [priceWritesEnabled])
  const effective = resolveVendorCombinationPrice(parentPrice, { price_override: priceOverride })
  const latestOverride = parseStoredPriceOverride({ price_override: priceOverride })
  const baselineChanged = editing && editingBaseline !== null && latestOverride.valid &&
    editingBaseline.price?.kobo !== latestOverride.price?.kobo

  const beginEdit = () => {
    if (!priceWritesEnabledRef.current || disabled || pending || !baselineReady || !effective.valid || !latestOverride.valid) return
    setEditingBaseline(latestOverride)
    setReviewRequired(false)
    setMode(effective.source === "custom" ? "custom" : "inherit")
    setCustomText(effective.override === null ? "" : String(effective.override.naira))
    setError(null)
    setEditing(true)
  }

  const save = async () => {
    if (!priceWritesEnabledRef.current || disabled || pending || !baselineReady || !effective.valid ||
        !editingBaseline || baselineChanged || reviewRequired || saveInFlight.current) return
    const choice = parseVendorPriceChoice(mode, customText)
    if (!choice) {
      setError("Enter a price from ₦0.01 to ₦9,999,999,999.99 with at most two decimal places.")
      return
    }
    setError(null)
    saveInFlight.current = true
    try {
      if (!priceWritesEnabledRef.current) return
      const result = await onSave(choice, editingBaseline)
      if (result === "saved") setEditing(false)
      if (result === "review") setReviewRequired(true)
    } finally {
      saveInFlight.current = false
    }
  }

  if (!effective.valid) {
    return <p className="text-sm text-red-700">Stored price is unavailable. Reload before editing.</p>
  }

  return (
    <div className="space-y-3 rounded-lg border border-zinc-200 bg-zinc-50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-zinc-900">
            {baselineReady ? "Selling price" : "Last verified price"}: {formatNaira(effective.effective.naira)}
          </p>
          {!baselineReady && <p className="text-xs text-amber-800">Current stored price is unavailable. Reload before saving.</p>}
          <p className="text-xs text-zinc-600">
            {effective.source === "inherited" ? "Inherits base price" : "Custom price"}
            {" · Base price: "}{formatNaira(effective.parent.naira)}
          </p>
        </div>
        {priceWritesEnabled && !editing && (
          <Button type="button" size="sm" variant="outline" onClick={beginEdit}
            disabled={disabled || pending || !baselineReady} aria-label={`Edit price for combination ${variantId}`}>
            Edit price
          </Button>
        )}
      </div>
      {!priceWritesEnabled && (
        <p className="text-xs text-zinc-500">Combination price editing is not available yet.</p>
      )}
      {priceWritesEnabled && editing && (
        <div className="space-y-3">
          {(baselineChanged || reviewRequired) && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <p>The stored price changed or the last save needs review. Your draft is retained. Latest verified price: {formatNaira(effective.effective.naira)}.</p>
              <Button type="button" size="sm" variant="outline" className="mt-2"
                disabled={disabled || pending || !baselineReady || !latestOverride.valid}
                onClick={() => {
                  if (!latestOverride.valid) return
                  setEditingBaseline(latestOverride)
                  setReviewRequired(false)
                  setError(null)
                }}>
                Review latest price and keep my draft
              </Button>
            </div>
          )}
          <fieldset disabled={disabled || pending} className="space-y-2 text-sm text-zinc-700">
            <legend className="font-medium">Price for this combination</legend>
            <label className="flex items-center gap-2">
              <input type="radio" name={`price-mode-${variantId}`} checked={mode === "inherit"}
                onChange={() => { setMode("inherit"); setError(null) }} />
              Inherit base product price
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name={`price-mode-${variantId}`} checked={mode === "custom"}
                onChange={() => { setMode("custom"); setError(null) }} />
              Set custom price
            </label>
          </fieldset>
          {mode === "custom" && (
            <label className="block text-sm font-medium text-zinc-700">
              Custom price in NGN
              <Input type="text" inputMode="decimal" autoComplete="off" value={customText}
                onChange={(event) => { setCustomText(event.target.value); setError(null) }}
                disabled={disabled || pending} aria-invalid={Boolean(error)}
                className="mt-1 h-10 rounded-lg border-zinc-200" />
            </label>
          )}
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={save}
              disabled={disabled || pending || !baselineReady || !editingBaseline || baselineChanged || reviewRequired}
              className="bg-zinc-900 text-white hover:bg-zinc-700">Save price</Button>
            <Button type="button" size="sm" variant="outline" disabled={pending}
              onClick={() => { setEditing(false); setEditingBaseline(null); setReviewRequired(false); setError(null) }}>Cancel</Button>
          </div>
        </div>
      )}
    </div>
  )
}
