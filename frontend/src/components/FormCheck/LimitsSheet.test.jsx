// @vitest-environment happy-dom
// Your limits for a pattern: switch a check off, move its thresholds (the other one follows when
// they would cross), put one or all back. The store is real; what lands in S.formLimits is checked.
// And a saved check names the checks its limits switched off.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createRoot } from 'react-dom/client'
import { DEF, useStore } from '../../store/useStore.js'
import { _setLangState } from '../../lib/i18n-core.ts'
import { LimitsSheet } from './LimitsSheet.jsx'
import ChecksList from './ChecksList.jsx'
import { synthClip, ph } from '../../lib/form/test-synth.js'
import { analyse } from '../../lib/form/engine.ts'

const mounted = []
function mount(el) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(el))
  return host
}
const row = (host, id) => host.querySelector(`[data-check="${id}"]`)
const field = (host, id, which) => row(host, id).querySelector(`input[data-lim="${which}"]`)
const type = (input, v) => {
  act(() => { input.focus() })
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
  act(() => { set.call(input, String(v)); input.dispatchEvent(new Event('input', { bubbles: true })) })
  act(() => { input.blur() })
}
const limits = () => useStore.getState().S.formLimits
const button = (host, text) => [...host.querySelectorAll('button')].find(b => b.textContent.includes(text))

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  useStore.setState({ S: structuredClone(DEF), user: null, config: null })
  _setLangState('en', null, null, null)
  document.body.innerHTML = ''
})
afterEach(() => { while (mounted.length) act(() => mounted.pop().unmount()) })

describe('LimitsSheet', () => {
  it('lists every check of the pattern with its built-in limits', () => {
    const host = mount(<LimitsSheet pattern="arm" close={() => {}} />)
    expect(host.querySelector('h3').textContent).toBe('Your limits: Curl')
    expect([...host.querySelectorAll('[data-check]')].map(r => r.dataset.check)).toEqual(['elbow-pinned', 'torso-swing', 'rom-top', 'rom-bottom'])
    expect(field(host, 'torso-swing', 'warn').value).toBe('8')
    expect(field(host, 'torso-swing', 'fail').value).toBe('15')
    expect(row(host, 'torso-swing').textContent).toContain('Good up to')
    expect(row(host, 'rom-bottom').textContent).toContain('Needs work below')
    expect(button(host, 'Reset all')).toBeUndefined()
  })

  it('switches a check off and back on', () => {
    const host = mount(<LimitsSheet pattern="arm" close={() => {}} />)
    act(() => row(host, 'torso-swing').querySelector('[role="switch"]').click())
    expect(limits()).toEqual({ arm: { 'torso-swing': { off: true } } })
    expect(field(host, 'torso-swing', 'warn')).toBeNull()
    act(() => row(host, 'torso-swing').querySelector('[role="switch"]').click())
    expect('formLimits' in useStore.getState().S).toBe(false)
  })

  it('keeps the last check on', () => {
    const host = mount(<LimitsSheet pattern="arm" close={() => {}} />)
    for (const id of ['elbow-pinned', 'torso-swing', 'rom-top']) act(() => row(host, id).querySelector('[role="switch"]').click())
    expect(row(host, 'rom-bottom').querySelector('[role="switch"]').disabled).toBe(true)
    expect(host.textContent).toContain('At least one check stays on.')
  })

  it('moves a limit, takes the other along when they would cross, and puts them back', () => {
    const host = mount(<LimitsSheet pattern="arm" close={() => {}} />)
    type(field(host, 'torso-swing', 'warn'), 12)
    expect(limits()).toEqual({ arm: { 'torso-swing': { warn: 12 } } })
    type(field(host, 'torso-swing', 'warn'), 20)
    expect(limits()).toEqual({ arm: { 'torso-swing': { warn: 20, fail: 20 } } })
    expect(row(host, 'torso-swing').textContent).toContain('Built in: 8° and 15°')
    act(() => button(row(host, 'torso-swing'), 'Use the built-in limits').click())
    expect('formLimits' in useStore.getState().S).toBe(false)
    type(field(host, 'rom-bottom', 'fail'), 160)          // '>=': a fail above warn lifts warn too
    expect(limits()).toEqual({ arm: { 'rom-bottom': { warn: 160, fail: 160 } } })
    act(() => button(host, 'Reset all to built-in').click())
    expect('formLimits' in useStore.getState().S).toBe(false)
  })
})

describe('a check scored with your limits', () => {
  it('says which checks were switched off, not that they were not measured', () => {
    const clip = synthClip({ sec: 12.5, frame: t => ({ knee: 178, lean: 2, arm: 3, elbow: 172 - 130 * ph(t, 3) }) })
    const record = analyse({ clip, pattern: 'arm', heightCm: 175, limits: { 'torso-swing': { off: true } } }).record
    const host = mount(<ChecksList record={record} />)
    expect(host.querySelector('[data-fc-off]').textContent).toBe('Switched off in your limits: No swinging.')
    expect(host.textContent).not.toContain('Not measured')
    expect([...host.querySelectorAll('.fc-check .nm')].map(n => n.firstChild.textContent)).not.toContain('No swinging')
  })
})
