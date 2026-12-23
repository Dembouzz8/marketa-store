"use client"

import { ChevronDown } from "lucide-react"
import { useId, useState, type ReactNode } from "react"
import { priceFilterSummary } from "@/components/catalogue-filter-summary"

export function CatalogueFilterSection({ title, summary, active, children }: {
  title: string
  summary: string
  active: boolean
  children: ReactNode
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [selection, setSelection] = useState({ summary, active })

  return <section className="rd-filter-section" onChange={event => {
    const section = event.currentTarget
    const checked = section.querySelector<HTMLInputElement>('input[type="radio"]:checked')
    if (checked) {
      setSelection({
        summary: checked.closest("label")?.querySelector("span")?.textContent ?? summary,
        active: checked.value !== "" && checked.value !== "all",
      })
    } else {
      const min = section.querySelector<HTMLInputElement>('[name="minPrice"]')?.value ?? ""
      const max = section.querySelector<HTMLInputElement>('[name="maxPrice"]')?.value ?? ""
      setSelection({ summary: priceFilterSummary(min, max), active: min !== "" || max !== "" })
    }
  }}>
    <h3><button type="button" id={`${id}-heading`} className="rd-filter-toggle"
      aria-expanded={open} aria-controls={`${id}-panel`} onClick={() => setOpen(value => !value)}>
      <span className="rd-filter-labels"><span className="rd-filter-title">{title}</span>
        <span className="rd-filter-summary" data-active={selection.active}>{selection.summary}</span></span>
      <ChevronDown aria-hidden="true" className="rd-filter-chevron" />
    </button></h3>
    <div id={`${id}-panel`} className="rd-filter-expansion" role="region"
      aria-labelledby={`${id}-heading`} aria-hidden={!open} inert={!open} data-open={open}>
      <div className="rd-filter-content">{children}</div>
    </div>
  </section>
}
