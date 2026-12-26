import { StorefrontStatus } from "@/components/storefront-status"

export default function ProductNotFound() {
  return <StorefrontStatus icon="product" title="Product not available" description="This product does not exist or is not currently available from an active Marketa vendor." href="/products" linkLabel="Browse products" />
}
