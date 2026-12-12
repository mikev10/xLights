import test from 'node:test'
import assert from 'node:assert/strict'
import { balanceRows } from './balanceRows.ts'

test('balanceRows', () => {
  assert.deepEqual(balanceRows(56, 56), [56])
  assert.deepEqual(balanceRows(56, 30), [28, 28])
  assert.deepEqual(balanceRows(56, 22), [19, 19, 18])
  assert.deepEqual(balanceRows(56, 14), [14, 14, 14, 14])
  assert.deepEqual(balanceRows(1, 22), [1])
  assert.deepEqual(balanceRows(0, 22), [])
  assert.deepEqual(balanceRows(5, 0), [5])
})
test('rows never differ by more than one', () => {
  for (let n = 1; n <= 80; n++) for (let m = 1; m <= 80; m++) {
    const r = balanceRows(n, m)
    assert.equal(r.reduce((a, b) => a + b, 0), n)
    assert.ok(Math.max(...r) - Math.min(...r) <= 1 && Math.max(...r) <= m)
  }
})
