import { StorefrontStatus } from "@/components/storefront-status"

export default function VendorStorefrontNotFound() {
  return <StorefrontStatus icon="vendor" title="Vendor store not found" description="This vendor storefront is unavailable. Browse the directory to find active stores on Marketa." href="/vendors" linkLabel="View all vendors" />
}
