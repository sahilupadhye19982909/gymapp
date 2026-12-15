import { describe, it, expect } from 'vitest'
import { poseSupport } from './support.ts'

const full = { WebAssembly, Worker: function () {}, createImageBitmap: () => {} }
describe('poseSupport', () => {
  it('is fine where WebAssembly with SIMD, workers and bitmaps exist', () => {
    expect(poseSupport(full)).toEqual({ ok: true, why: null })
  })
  it('names what is missing', () => {
    expect(poseSupport({ ...full, WebAssembly: undefined }).why).toBe('wasm')
    expect(poseSupport({ ...full, WebAssembly: { validate: () => false } }).why).toBe('simd')
    expect(poseSupport({ ...full, WebAssembly: { validate: () => { throw new Error('x') } } }).why).toBe('simd')
    expect(poseSupport({ ...full, Worker: undefined }).why).toBe('worker')
    expect(poseSupport({ ...full, createImageBitmap: undefined }).why).toBe('bitmap')
  })
})
