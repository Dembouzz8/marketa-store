import type {
  PublicProductVariantAxis,
  PublicProductVariantCombination,
  PublicProductVariantProjection,
  PublicProductVariantValue,
} from "@/types"

export type VariantSelectionState = Record<string, string>
export type VariantValueAvailability =
  | "available"
  | "out_of_stock"
  | "unavailable"

const sizeCollator = new Intl.Collator("en", { numeric: true, sensitivity: "base" })

function clothingSizeRank(label: string): number | null {
  const size = label.trim().toUpperCase().replace(/[\s_-]+/gu, "")
  if (size === "EXTRASMALL") return 2
  if (size === "SMALL") return 3
  if (size === "MEDIUM") return 4
  if (size === "LARGE") return 5
  if (size === "EXTRALARGE") return 6
  if (/^X+S$/u.test(size)) return 3 - (size.length - 1)
  if (size === "S") return 3
  if (size === "M") return 4
  if (size === "L") return 5
  if (/^X+L$/u.test(size)) return 5 + size.length - 1
  const numberedExtraLarge = /^(\d+)XL$/u.exec(size)
  return numberedExtraLarge ? 5 + Number(numberedExtraLarge[1]) : null
}

/** Sort sizes naturally without changing the vendor's configured value set. */
export function sortVariantValues(axis: PublicProductVariantAxis): PublicProductVariantValue[] {
  if (!/\bsize\b/iu.test(axis.label)) return axis.values

  return [...axis.values].sort((left, right) => {
    const leftRank = clothingSizeRank(left.label)
    const rightRank = clothingSizeRank(right.label)
    if (leftRank !== null && rightRank !== null) return leftRank - rightRank
    if (leftRank !== null) return -1
    if (rightRank !== null) return 1

    const leftNumeric = /^\d+(?:\.\d+)?$/u.test(left.label.trim())
    const rightNumeric = /^\d+(?:\.\d+)?$/u.test(right.label.trim())
    if (leftNumeric !== rightNumeric) return leftNumeric ? -1 : 1
    return sizeCollator.compare(left.label, right.label) || left.position - right.position
  })
}

function valueForAxis(
  combination: PublicProductVariantCombination,
  axisId: string
): string | null {
  return (
    combination.selections.find((selection) => selection.axis_id === axisId)
      ?.value_id ?? null
  )
}

function matchesEarlierSelections(
  combination: PublicProductVariantCombination,
  projection: PublicProductVariantProjection,
  selections: VariantSelectionState,
  axisId: string
): boolean {
  const targetAxis = projection.axes.find((axis) => axis.id === axisId)
  if (!targetAxis) return false

  return projection.axes.every(
    (axis) =>
      axis.position >= targetAxis.position ||
      selections[axis.id] === undefined ||
      valueForAxis(combination, axis.id) === selections[axis.id]
  )
}

export function getSelectableVariantValueIds(
  projection: PublicProductVariantProjection,
  selections: VariantSelectionState,
  axisId: string
): Set<string> {
  const selectable = new Set<string>()

  for (const combination of projection.combinations) {
    if (
      combination.stock <= 0 ||
      !matchesEarlierSelections(combination, projection, selections, axisId)
    ) {
      continue
    }

    const valueId = valueForAxis(combination, axisId)
    if (valueId) selectable.add(valueId)
  }

  return selectable
}

/** Distinguishes an existing sold-out combination from one never created. */
export function getVariantValueAvailability(
  projection: PublicProductVariantProjection,
  selections: VariantSelectionState,
  axisId: string,
  valueId: string
): VariantValueAvailability {
  const matches = projection.combinations.filter(
    (combination) =>
      valueForAxis(combination, axisId) === valueId &&
      matchesEarlierSelections(combination, projection, selections, axisId)
  )
  if (matches.some((combination) => combination.stock > 0)) return "available"
  return matches.length > 0 ? "out_of_stock" : "unavailable"
}

export function reconcileVariantSelection(
  projection: PublicProductVariantProjection,
  selections: VariantSelectionState,
  changedAxisId: string,
  changedValueId: string
): VariantSelectionState {
  const selectableValues = getSelectableVariantValueIds(
    projection,
    selections,
    changedAxisId
  )
  if (!selectableValues.has(changedValueId)) return selections

  let candidates = projection.combinations.filter(
    (combination) =>
      combination.stock > 0 &&
      valueForAxis(combination, changedAxisId) === changedValueId &&
      matchesEarlierSelections(
        combination,
        projection,
        selections,
        changedAxisId
      )
  )

  const next: VariantSelectionState = { [changedAxisId]: changedValueId }

  for (const axis of projection.axes) {
    if (axis.id === changedAxisId) continue
    const selectedValueId = selections[axis.id]
    if (!selectedValueId) continue

    const compatible = candidates.filter(
      (combination) => valueForAxis(combination, axis.id) === selectedValueId
    )
    if (compatible.length > 0) {
      next[axis.id] = selectedValueId
      candidates = compatible
    }
  }

  return next
}

/** Retain only selections still reachable in a refreshed explicit projection. */
export function retainReachableVariantSelection(
  projection: PublicProductVariantProjection,
  selections: VariantSelectionState
): VariantSelectionState {
  const retained: VariantSelectionState = {}
  for (const axis of projection.axes) {
    const valueId = selections[axis.id]
    if (valueId && getSelectableVariantValueIds(projection, retained, axis.id).has(valueId)) {
      retained[axis.id] = valueId
    }
  }
  return retained
}

export function resolveSelectedVariant<T extends PublicProductVariantCombination>(
  projection: Omit<PublicProductVariantProjection, "combinations"> & { combinations: T[] },
  selections: VariantSelectionState
): T | null {
  const selectedAxisIds = Object.keys(selections)
  if (
    selectedAxisIds.length !== projection.axes.length ||
    projection.axes.some((axis) => typeof selections[axis.id] !== "string") ||
    selectedAxisIds.some(
      (axisId) => !projection.axes.some((axis) => axis.id === axisId)
    )
  ) {
    return null
  }

  return (
    projection.combinations.find(
      (combination) =>
        combination.stock > 0 &&
        projection.axes.every(
          (axis) => valueForAxis(combination, axis.id) === selections[axis.id]
        )
    ) ?? null
  )
}
