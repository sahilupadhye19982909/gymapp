// Every screen between a 320px phone and a desktop monitor, held either way. The phone and the
// desktop layouts already existed; this covers the sizes between and beside them: a tablet held
// upright (a 720px column and a floating tab bar rather than a phone's column and five buttons
// stretched across the screen), a phone held sideways (a one-line tab bar, so the page is not a
// strip between two bars) and the notch or navigation bar on a side. happy-dom applies no media
// queries, so this reads the rules from index.css itself.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

function mediaBody(query) {
  const at = css.indexOf(`@media ${query}{`)
  expect(at, query).toBeGreaterThanOrEqual(0)
  let depth = 0
  const open = css.indexOf('{', at)
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++
    else if (css[i] === '}' && --depth === 0) return css.slice(open + 1, i)
  }
  throw new Error('unclosed ' + query)
}
const rule = (text, selector) => {
  const m = text.match(new RegExp('(?:^|[}\\s])' + selector.replace(/[.#()[\]]/g, '\\$&') + '\\{([^}]*)\\}'))
  return m ? m[1] : ''
}

describe('a tablet held upright (700 to 999px wide)', () => {
  const tablet = mediaBody('(min-width:700px) and (max-width:999px) and (min-height:540px)')

  it('widens the page past the phone column', () => {
    expect(rule(tablet, '#app')).toMatch(/max-width:720px/)
  })

  it('floats the tab bar instead of stretching it across the screen', () => {
    const bar = rule(tablet, '#tabbar')
    expect(bar).toMatch(/width:520px/)
    expect(bar).toMatch(/border-radius/)
    expect(bar).toMatch(/bottom:calc\(12px \+ var\(--sab\)\)/)
  })

  it('lifts the rest timer clear of the floating bar', () => {
    expect(rule(tablet, '#timer')).toMatch(/bottom:calc\(108px \+ var\(--sab\)\)/)
  })
})

describe('a phone held sideways', () => {
  const short = mediaBody('(orientation:landscape) and (max-height:539px)')

  it('puts each tab label beside its icon, on one line', () => {
    expect(rule(short, '#tabbar button')).toMatch(/flex-direction:row/)
    expect(rule(short, '#tabbar button.start')).toMatch(/margin-top:0/)
  })

  it('moves what sits on the tab bar down with it', () => {
    expect(rule(short, '#timer')).toMatch(/bottom:calc\(60px \+ var\(--sab\)\)/)
    expect(rule(short, '#totop')).toMatch(/bottom:calc\(60px \+ var\(--sab\)\)/)
  })

  it('leaves the portrait tablet layout to screens tall enough for it', () => {
    // The tablet block's height floor and this block's ceiling meet, so no screen gets both.
    expect(css).toContain('@media (min-width:700px) and (max-width:999px) and (min-height:540px){')
  })
})

describe('the sides of the screen', () => {
  it('keeps the page, the tab bar, the sheets and the rest timer clear of a side notch', () => {
    expect(rule(css, 'body')).toMatch(/padding-left:var\(--sal\);padding-right:var\(--sar\)/)
    expect(rule(css, '#tabbar')).toMatch(/padding:7px calc\(6px \+ var\(--sar\)\) calc\(6px \+ var\(--sab\)\) calc\(6px \+ var\(--sal\)\)/)
    expect(rule(css, '.sheet')).toMatch(/left:var\(--sal\);right:var\(--sar\)/)
    expect(rule(css, '#timer')).toMatch(/left:calc\(12px \+ var\(--sal\)\);right:calc\(12px \+ var\(--sar\)\)/)
  })

  it('never stretches a sheet or the rest timer across a wide screen', () => {
    expect(rule(css, '.sheet')).toMatch(/max-width:640px;margin-inline:auto/)
    expect(rule(css, '#timer')).toMatch(/max-width:520px;margin-inline:auto/)
  })
})

describe('the live coach (components/FormCheck)', () => {
  const fc = readFileSync(resolve(process.cwd(), 'src/components/FormCheck/form-check.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  const block = query => {
    const at = fc.indexOf(`@media ${query}{`)
    expect(at, query).toBeGreaterThanOrEqual(0)
    let depth = 0
    for (let i = fc.indexOf('{', at); i < fc.length; i++) {
      if (fc[i] === '{') depth++
      else if (fc[i] === '}' && --depth === 0) return fc.slice(at, i + 1)
    }
    throw new Error('unclosed ' + query)
  }

  it('puts the camera beside the guidance when the screen is held sideways', () => {
    const side = block('(orientation:landscape) and (min-width:600px)')
    expect(side).toMatch(/\.fc-live\{display:grid;grid-template-columns:minmax\(0,1\.7fr\)/)
    expect(side).toMatch(/\.fc-live-stage\{position:sticky;top:0/)
  })

  it('gives the camera more than a 640px sheet on a wide screen', () => {
    expect(block('(min-width:800px),(orientation:landscape) and (min-width:600px)')).toMatch(/\.sheet:has\(\.fc-live\)\{[^}]*max-width:min\(1240px/)
  })

  it('keeps Start and Finish set above the fold on a phone held sideways', () => {
    expect(block('(orientation:landscape) and (min-width:600px) and (max-height:539px)')).toMatch(/\.fc-live-side \.fc-actions\{order:-1\}/)
  })
})
