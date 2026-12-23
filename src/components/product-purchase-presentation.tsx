"use client"

import { LockKeyhole, ShoppingBasket } from "lucide-react"
import { formatPublicKobo } from "@/lib/public-pricing"

export function ProductSubtotal({ unitKobo, quantity, pendingLabel = "Choose options first" }: { unitKobo: number | null; quantity: number; pendingLabel?: string }) {
  const amount = unitKobo === null ? null : unitKobo * quantity
  return <div className="rd-buy-subtotal" aria-live="polite"><span>Subtotal for {quantity} {quantity === 1 ? "item" : "items"}</span>
    <b>{amount !== null && Number.isSafeInteger(amount) && amount > 0 ? formatPublicKobo(amount) : pendingLabel}</b></div>
}

export function ProductPayNote() {
  return <p className="rd-pay-line"><LockKeyhole size={16} aria-hidden="true" />Secure checkout with Paystack. Your card details never go to the vendor.</p>
}

export function ProductStickyAction({ price, disabled, onAdd }: { price: string; disabled: boolean; onAdd: () => void }) {
  return <div className="rd-product-sticky"><div><span>Price</span><b>{price}</b></div>
    <button type="button" disabled={disabled} onClick={onAdd}><ShoppingBasket size={18} aria-hidden="true" />Add to basket</button></div>
}
