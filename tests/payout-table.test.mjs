import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import vm from "node:vm"
import { fileURLToPath } from "node:url"
import ts from "typescript"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const source = fs.readFileSync(path.join(root, "src/components/vendor/payout-table.tsx"), "utf8")
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX,
    esModuleInterop: true,
  },
}).outputText
const jsx = (type, props, key) => ({ type, props: props ?? {}, key })
const loadedModule = { exports: {} }
vm.runInNewContext(compiled, {
  module: loadedModule,
  exports: loadedModule.exports,
  require(name) {
    if (name === "react/jsx-runtime") return { jsx, jsxs: jsx }
    if (name === "lucide-react") return { Wallet: "wallet-icon" }
    if (name === "@/lib/utils") return {
      cn: (...values) => values.filter(Boolean).join(" "),
      formatNaira: (value) => `money(${String(value)})`,
    }
    throw new Error(`Unexpected module: ${name}`)
  },
}, { filename: "payout-table.tsx" })

function nodes(tree, predicate) {
  if (Array.isArray(tree)) return tree.flatMap((child) => nodes(child, predicate))
  if (tree === null || typeof tree !== "object") return []
  return [
    ...(predicate(tree) ? [tree] : []),
    ...nodes(tree.props?.children, predicate),
  ]
}

function textContent(tree) {
  if (Array.isArray(tree)) return tree.map(textContent).join("")
  if (tree === null || tree === undefined || typeof tree === "boolean") return ""
  if (typeof tree !== "object") return String(tree)
  return textContent(tree.props?.children)
}

function entry(id, type, amount, overrides = {}) {
  return {
    id, type, amount, reference: `reference-${id}`, description: `description-${id}`,
    created_at: "2026-01-02T12:00:00Z", order_id: null, ...overrides,
  }
}

function presentation(entries, balance) {
  const tree = loadedModule.exports.PayoutTable({ entries, balance })
  const tbody = nodes(tree, (node) => node.type === "tbody")[0]
  const rows = tbody ? nodes(tbody, (node) => node.type === "tr") : []
  return {
    tree,
    rowIds: rows.map((row) => row.key),
    rowBalances: rows.map((row) => textContent(nodes(row, (node) => node.type === "td").at(-1))),
  }
}

function originalBalances(entries, balance) {
  let runningBalance = balance
  return entries.map((item) => {
    const currentBalance = runningBalance
    runningBalance = item.type === "credit"
      ? runningBalance - Number(item.amount)
      : runningBalance + Number(item.amount)
    return `money(${String(currentBalance)})`
  })
}

test("empty ledger preserves balance, totals, timing text, and empty state", () => {
  const { tree, rowIds, rowBalances } = presentation([], -15)
  assert.deepEqual(rowIds, [])
  assert.deepEqual(rowBalances, [])
  const text = textContent(tree)
  assert.match(text, /No transactions yet/)
  assert.match(text, /Credits and debits will appear here/)
  assert.match(text, /Payouts are processed automatically at T\+7 days/)
  assert.equal((text.match(/money\(-15\)/g) ?? []).length, 2)
  assert.match(text, /Total Creditsmoney\(0\)/)
  assert.match(text, /Total Debitsmoney\(0\)/)
})

test("single credit displays the balance before subtraction", () => {
  const { tree, rowIds, rowBalances } = presentation([entry("credit", "credit", 5000)], 20000)
  assert.deepEqual(rowIds, ["credit"])
  assert.deepEqual(rowBalances, ["money(20000)"])
  assert.match(textContent(tree), /Total Creditsmoney\(5000\)/)
  assert.match(textContent(tree), /Total Debitsmoney\(0\)/)
})

test("single debit displays the balance before addition", () => {
  const { tree, rowBalances } = presentation([entry("debit", "debit", 2000)], 20000)
  assert.deepEqual(rowBalances, ["money(20000)"])
  assert.match(textContent(tree), /Total Creditsmoney\(0\)/)
  assert.match(textContent(tree), /Total Debitsmoney\(2000\)/)
})

test("mixed ledger preserves source order, identities, and original row balances", () => {
  const entries = [
    entry("first", "credit", 5000, { product_names: "First product" }),
    entry("second", "debit", 2000, { product_names: "Second product" }),
    entry("third", "credit", 3000),
  ]
  const { tree, rowIds, rowBalances } = presentation(entries, 20000)
  assert.deepEqual(rowIds, ["first", "second", "third"])
  assert.deepEqual(rowBalances, ["money(20000)", "money(15000)", "money(17000)"])
  assert.deepEqual(rowBalances, originalBalances(entries, 20000))
  const text = textContent(tree)
  assert.match(text, /Total Creditsmoney\(8000\)/)
  assert.match(text, /Total Debitsmoney\(2000\)/)
  assert.match(text, /Net Balancemoney\(20000\)/)
  assert.match(text, /First productSale credit/)
  assert.match(text, /Second productRefund reversal/)
  assert.match(text, /description-third/)
})

test("zero amounts and zero initial balance preserve each displayed row", () => {
  const entries = [entry("one", "credit", 0), entry("two", "debit", 0)]
  const result = presentation(entries, 0)
  assert.deepEqual(result.rowBalances, ["money(0)", "money(0)"])
  assert.deepEqual(result.rowBalances, originalBalances(entries, 0))
  assert.match(textContent(result.tree), /Net Balancemoney\(0\)/)
})

test("fractional and numeric-string amounts use Number conversion and original operation order", () => {
  const entries = [
    entry("one", "credit", "0.25"),
    entry("two", "debit", 0.1),
    entry("three", "credit", "0.05"),
  ]
  const { tree, rowBalances } = presentation(entries, -2.5)
  assert.deepEqual(rowBalances, originalBalances(entries, -2.5))
  assert.deepEqual(rowBalances, ["money(-2.5)", "money(-2.75)", "money(-2.65)"])
  assert.match(textContent(tree), /Total Creditsmoney\(0.3\)/)
  assert.match(textContent(tree), /Total Debitsmoney\(0.1\)/)
  assert.match(textContent(tree), /Net Balancemoney\(-2.5\)/)
})

test("repeated calculation is stable and does not mutate entries", () => {
  const entries = [
    Object.freeze(entry("one", "debit", "2.5")),
    Object.freeze(entry("two", "credit", 1.25)),
  ]
  Object.freeze(entries)
  const before = structuredClone(entries)
  const first = presentation(entries, 0)
  const second = presentation(entries, 0)
  assert.deepEqual(first.rowIds, second.rowIds)
  assert.deepEqual(first.rowBalances, second.rowBalances)
  assert.deepEqual(first.rowBalances, originalBalances(entries, 0))
  assert.deepEqual(entries, before)
})
