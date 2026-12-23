import assert from "node:assert/strict"
import fs from "node:fs"
import test from "node:test"
import vm from "node:vm"
import ts from "typescript"

const jsx = (type, props) => ({ type, props })
function load(file, mocks = {}) {
  const source = fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8")
  const output = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText
  const loaded = { exports: {} }
  vm.runInNewContext(output, { module: loaded, exports: loaded.exports,
    require(name) {
      if (name in mocks) return mocks[name]
      throw new Error(`Unexpected import ${name}`)
    },
  })
  return loaded.exports
}
const summaries = load("src/components/catalogue-filter-summary.ts")
function section(props) {
  const states = []
  let cursor = 0
  const { CatalogueFilterSection } = load("src/components/catalogue-filter-section.tsx", {
    "react/jsx-runtime": { jsx, jsxs: jsx },
    "react": { useId: () => "filter-test", useState(initial) {
      const index = cursor++
      if (!(index in states)) states[index] = initial
      return [states[index], value => { states[index] = typeof value === "function" ? value(states[index]) : value }]
    } },
    "lucide-react": { ChevronDown: "svg" },
    "@/components/catalogue-filter-summary": summaries,
  })
  return () => {
    cursor = 0
    const tree = CatalogueFilterSection(props)
    const button = tree.props.children[0].props.children
    const panel = tree.props.children[1]
    return { tree, button, panel, summary: button.props.children[0].props.children[1].props.children }
  }
}

test("sections start collapsed, toggle independently, and retain their mounted controls", () => {
  const controls = { type: "input", props: { name: "category", value: "fashion" } }
  const category = section({ title: "Category", summary: "Fashion", active: true, children: controls })
  const vendor = section({ title: "Vendor", summary: "All vendors", active: false })
  let rendered = category()
  assert.equal(rendered.button.props.type, "button")
  assert.equal(rendered.button.props["aria-expanded"], false)
  assert.equal(rendered.panel.props.inert, true)
  assert.equal(rendered.button.props["aria-controls"], rendered.panel.props.id)
  assert.equal(rendered.panel.props["aria-labelledby"], rendered.button.props.id)
  rendered.button.props.onClick()
  vendor().button.props.onClick()
  assert.equal(category().button.props["aria-expanded"], true)
  assert.equal(vendor().button.props["aria-expanded"], true)
  category().button.props.onClick()
  rendered = category()
  assert.equal(rendered.panel.props.children.props.children, controls)
  assert.equal(rendered.summary, "Fashion")
  assert.equal(vendor().button.props["aria-expanded"], true)
})

test("radio selection summaries update before submission and survive collapse", () => {
  const render = section({ title: "Availability", summary: "All products", active: false })
  render().button.props.onClick()
  render().tree.props.onChange({ currentTarget: { querySelector: () => ({
    value: "in-stock", closest: () => ({ querySelector: () => ({ textContent: "In stock only" }) }),
  }) } })
  render().button.props.onClick()
  assert.equal(render().summary, "In stock only")
  assert.equal(render().button.props.children[0].props.children[1].props["data-active"], true)
})

test("custom price summary reads both existing inputs without changing them", () => {
  const render = section({ title: "Price range", summary: "Any price", active: false })
  render().tree.props.onChange({ currentTarget: { querySelector: selector =>
    selector.includes("radio") ? null : { value: selector.includes("minPrice") ? "0" : "50000.25" },
  } })
  assert.equal(render().summary, "₦0 to ₦50,000.25")
})

test("price summaries cover open bounds, zero, and unrestricted selection", () => {
  assert.equal(summaries.priceFilterSummary("", ""), "Any price")
  assert.equal(summaries.priceFilterSummary("0", ""), "From ₦0")
  assert.equal(summaries.priceFilterSummary("", "10000"), "Up to ₦10,000")
  assert.equal(summaries.priceFilterSummary("10000", "50000"), "₦10,000 to ₦50,000")
})
