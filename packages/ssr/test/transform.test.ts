import fs from 'node:fs/promises';
import path from 'node:path';
import url from 'node:url';

import { describe, it, expect } from 'vitest';
import esbuild from 'esbuild';

import { transform } from '../src/transform.js';

function removeFileNameLines (code: string) {
  return code.replace(/^\s*fileName:.*,\n/gm, '');
}

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
const templatePath = path.resolve(__dirname, '__fixtures__', 'app.tsx')
const template = await fs.readFile(templatePath, 'utf-8');
const code = removeFileNameLines((await esbuild.transform(template, {
  loader: 'tsx',
  jsx: 'automatic', // Use React 17+ JSX transform
  jsxDev: true,
  sourcefile: templatePath,
})).code);

describe('transform', () => {
  it('should transform the code using "scoped"', async () => {
    const transformedCode = await transform(code, templatePath, {
      from: 'component-library-react',
      module: import('component-library-react'),
      hydrateModule: import('component-library/hydrate'),
      serializeShadowRoot: 'scoped',
    })
    if (!transformedCode) {
      throw new Error('No transformed code')
    }
    expect(removeFileNameLines(transformedCode)).toMatchSnapshot()
  })

  it('should transform the code using "declarative-shadow-dom"', async () => {
    const transformedCode = await transform(code, templatePath, {
      from: 'component-library-react',
      module: import('component-library-react'),
      hydrateModule: import('component-library/hydrate'),
      serializeShadowRoot: 'declarative-shadow-dom',
    })
    if (!transformedCode) {
      throw new Error('No transformed code')
    }
    expect(removeFileNameLines(transformedCode)).toMatchSnapshot()
  })

  it('should declare the props helper once when two plugin instances transform the same module', async () => {
    const source = (await esbuild.transform(
      `import { MyComponent } from 'component-library-react'
      import { MyCounter } from 'lib-b'
      export const App = () => <><MyComponent first="John" /><MyCounter /></>`,
      { loader: 'jsx', jsx: 'automatic', format: 'esm' }
    )).code
    const { MyCounter, ...libraryA } = await import('component-library-react')
    const hydrateModule = import('component-library/hydrate')

    const once = await transform(source, templatePath, { from: 'component-library-react', module: Promise.resolve(libraryA), hydrateModule })
    const twice = await transform(once!, templatePath, { from: 'lib-b', module: Promise.resolve({ MyCounter }), hydrateModule })

    expect(twice!.match(/^const stencilSafeProps\$ =/gm)).toHaveLength(1)
    await expect(esbuild.transform(twice!, { loader: 'jsx', format: 'esm' })).resolves.toBeDefined()
  })

  it('should not declare the props helper when no component is rendered', async () => {
    const source = (await esbuild.transform(
      `import { MyComponent } from 'component-library-react'
      export const App = () => <div>{String(MyComponent)}</div>`,
      { loader: 'jsx', jsx: 'automatic', format: 'esm' }
    )).code

    const transformed = await transform(source, templatePath, {
      from: 'component-library-react',
      module: import('component-library-react'),
      hydrateModule: import('component-library/hydrate'),
    })

    expect(transformed).not.toContain('stencilSafeProps$')
  })

  it('should pass the declared on* props and their attribute names to the wrapper', async () => {
    const source = (await esbuild.transform(
      `import { MyComponent } from 'component-library-react'
      export const App = ({ status }) => <MyComponent online={status} />`,
      { loader: 'jsx', jsx: 'automatic', format: 'esm' }
    )).code
    const hydrateModule = {
      renderToString: async (_tpl: string, options: { afterHydrate?: (doc: unknown) => void }) => {
        const el = { onFake: 'set by the app' }
        for (const [prop, attribute] of [['online', 'undefined'], ['onGestureStart', 'on-gesture-start'], ['onclick', 'undefined']]) {
          const descriptor = { get: () => undefined, configurable: true, enumerable: true }
          Object.defineProperty(el, prop, descriptor)
          Object.defineProperty(el, attribute, descriptor)
        }
        options.afterHydrate?.({ querySelector: () => el })
        return {
          html: ['<my-component class="hydrated">', '<template shadowrootmode="open">', '<div></div>', '</template>', '</my-component>'].join('\n'),
          styles: [],
        }
      },
    }

    const transformed = await transform(source, templatePath, {
      from: 'component-library-react',
      module: Promise.resolve({ MyComponent: () => null }),
      hydrateModule: Promise.resolve(hydrateModule),
    })

    expect(transformed).toContain('stencilSafeProps$(props, { "online": "online", "onGestureStart": "on-gesture-start" })')
  })

  it('should pass props named like standard HTML props to the component', async () => {
    const source = (await esbuild.transform(
      `import { MyComponent } from 'component-library-react'
      export const App = () => <MyComponent maxLength={10} first="John" />`,
      { loader: 'jsx', jsx: 'automatic', format: 'esm' }
    )).code
    const el: Record<string, unknown> = {}
    let rendered = ''
    const hydrateModule = {
      renderToString: async (tpl: string, options: { beforeHydrate?: (doc: unknown) => void }) => {
        rendered = tpl
        options.beforeHydrate?.({ querySelector: () => el })
        return {
          html: ['<my-component class="hydrated">', '<template shadowrootmode="open">', '<div></div>', '</template>', '</my-component>'].join('\n'),
          styles: [],
        }
      },
    }

    await transform(source, templatePath, {
      from: 'component-library-react',
      module: Promise.resolve({ MyComponent: () => null }),
      hydrateModule: Promise.resolve(hydrateModule),
    })

    // `maxlength` isn't the attribute of a `maxLength` Stencil prop (`max-length`), so it's set as a property
    expect(rendered).toContain('first="John"')
    expect(el).toEqual({ maxLength: 10 })
  })
})

describe('transform wrapper element', () => {
  /**
   * Components are rendered through a `display: contents` wrapper. A browser only assigns the direct
   * children of a shadow host to a slot, so the wrapper has to carry the `slot` prop of the component
   * it wraps. Otherwise a component passed to a named slot is never assigned to it.
   */
  const wrapperPattern = /jsxDEV\("div", \{ style: \{ display: "contents" \}[^\n]*/g

  it.each([
    { serializeShadowRoot: 'scoped', strategy: undefined },
    { serializeShadowRoot: 'scoped', strategy: 'nextjs' },
    { serializeShadowRoot: 'declarative-shadow-dom', strategy: 'nextjs' },
  ] as const)('should forward the `slot` prop to every wrapper using "$serializeShadowRoot" and strategy "$strategy"', async ({ serializeShadowRoot, strategy }) => {
    const transformedCode = await transform(code, templatePath, {
      from: 'component-library-react',
      module: import('component-library-react'),
      hydrateModule: import('component-library/hydrate'),
      serializeShadowRoot,
      strategy,
    })
    if (!transformedCode) {
      throw new Error('No transformed code')
    }

    const wrappers = removeFileNameLines(transformedCode).match(wrapperPattern) ?? []
    expect(wrappers.length).toBeGreaterThan(0)
    for (const wrapper of wrappers) {
      expect(wrapper).toContain('slot: props.slot')
    }
  })
})
