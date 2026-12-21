import esbuild from 'esbuild';
import { describe, it, expect } from 'vitest';

import {
  SAFE_PROPS_HELPER,
  getDeclaredOnPropAttributes,
  serializeScopedComponent,
  serializeShadowComponent,
} from '../src/utils';

const shadowHtml = [
  '<my-component class="hydrated sc-my-component-h" s-id="1">',
  '  <template shadowrootmode="open">',
  '    <div>Hello</div>',
  '  </template>',
  '</my-component>',
];

const scopedHtml = [
  '<my-button-scoped class="hydrated sc-my-button-scoped-h" s-id="1">',
  '  <button>Hi</button>',
  '</my-button-scoped>',
];

type Element = { type: unknown; props: Record<string, unknown> };

// Runs a generated wrapper against a stub JSX runtime and returns the props that reach the `tagName` element.
const renderWrapper = async (code: string, identifier: string, props: Record<string, unknown>, tagName: string) => {
  const { code: compiled } = await esbuild.transform(`${SAFE_PROPS_HELPER}\n${code}\nreturn ${identifier};`, {
    loader: 'jsx',
    jsx: 'transform',
    jsxFactory: 'h',
    jsxFragment: 'Fragment',
  });
  const h = (type: unknown, elementProps: Record<string, unknown> | null, ...children: unknown[]): Element => ({
    type,
    props: { ...elementProps, children },
  });
  const Wrapper = new Function('h', 'Fragment', compiled)(h, 'Fragment');
  const find = (node: unknown): Element | undefined => {
    if (!node || typeof node !== 'object') return undefined;
    const el = node as Element;
    if (el.type === tagName) return el;
    for (const child of [el.props?.children].flat(Infinity)) {
      const found = find(child);
      if (found) return found;
    }
    return undefined;
  };
  return find(Wrapper(props))!.props;
};

describe('generated wrappers', () => {
  it('should not pass a spread string on* prop to the element', async () => {
    const code = serializeShadowComponent(shadowHtml, 'MyComponent$0', undefined, 'react');

    const elementProps = await renderWrapper(code, 'MyComponent$0', { ONCLICK: 'alert(1)' }, 'my-component');

    expect(elementProps).not.toHaveProperty('ONCLICK');
  });

  it('should not pass a spread string on* prop to a scoped element', async () => {
    const code = serializeScopedComponent(scopedHtml, 'MyButtonScoped$0', [], 'react');

    const elementProps = await renderWrapper(code, 'MyButtonScoped$0', { ONCLICK: 'alert(1)' }, 'my-button-scoped');

    expect(elementProps).not.toHaveProperty('ONCLICK');
  });

  it('should not pass a spread string on* prop to the server-rendered element in Next.js', async () => {
    const code = serializeShadowComponent(shadowHtml, 'MyComponent$0', undefined, 'nextjs');

    const elementProps = await renderWrapper(code, 'MyComponent$0', { ONCLICK: 'alert(1)' }, 'my-component');

    expect(elementProps).not.toHaveProperty('ONCLICK');
  });

  it('should not pass a spread innerHTML or outerHTML prop to the element', async () => {
    const code = serializeShadowComponent(shadowHtml, 'MyComponent$0', undefined, 'react');

    const elementProps = await renderWrapper(
      code,
      'MyComponent$0',
      { innerHTML: '<img src=x onerror=alert(1)>', outerHTML: '<img src=x onerror=alert(1)>' },
      'my-component'
    );

    expect(elementProps).not.toHaveProperty('innerHTML');
    expect(elementProps).not.toHaveProperty('outerHTML');
  });

  it('should pass a runtime value for a declared on* prop to the element', async () => {
    const code = serializeShadowComponent(shadowHtml, 'MyComponent$0', undefined, 'react', { online: 'online' });

    const elementProps = await renderWrapper(
      code,
      'MyComponent$0',
      { online: 'yes', ONCLICK: 'alert(1)' },
      'my-component'
    );

    expect(elementProps.online).toBe('yes');
    expect(elementProps).not.toHaveProperty('ONCLICK');
  });

  it('should pass a runtime value for a declared on* prop under its attribute name', async () => {
    const code = serializeShadowComponent(shadowHtml, 'MyComponent$0', undefined, 'react', {
      onGestureStart: 'on-gesture-start',
    });

    const elementProps = await renderWrapper(code, 'MyComponent$0', { onGestureStart: 'alert(1)' }, 'my-component');

    expect(elementProps['on-gesture-start']).toBe('alert(1)');
    expect(elementProps).not.toHaveProperty('onGestureStart');
  });

  it('should not pass an object value for a declared on* prop to the element', async () => {
    const code = serializeShadowComponent(shadowHtml, 'MyComponent$0', undefined, 'react', {
      onGestureStart: 'on-gesture-start',
    });

    const elementProps = await renderWrapper(code, 'MyComponent$0', { onGestureStart: ['alert(1)'] }, 'my-component');

    expect(elementProps).not.toHaveProperty('onGestureStart');
    expect(elementProps).not.toHaveProperty('on-gesture-start');
  });

  it('should pass a runtime value for a declared on* prop to a scoped element', async () => {
    const code = serializeScopedComponent(scopedHtml, 'MyButtonScoped$0', [], 'react', { online: 'online' });

    const elementProps = await renderWrapper(code, 'MyButtonScoped$0', { online: 'yes' }, 'my-button-scoped');

    expect(elementProps.online).toBe('yes');
  });

  it('should pass a runtime value for a declared on* prop to the server-rendered element in Next.js', async () => {
    const code = serializeShadowComponent(shadowHtml, 'MyComponent$0', undefined, 'nextjs', { online: 'online' });

    const elementProps = await renderWrapper(code, 'MyComponent$0', { online: 'yes' }, 'my-component');

    expect(elementProps.online).toBe('yes');
  });

  it('should still pass event handlers and other props to the element', async () => {
    const code = serializeShadowComponent(shadowHtml, 'MyComponent$0', undefined, 'react');
    const onClick = () => {};

    const elementProps = await renderWrapper(code, 'MyComponent$0', { onClick, first: 'John' }, 'my-component');

    expect(elementProps.onClick).toBe(onClick);
    expect(elementProps.first).toBe('John');
  });
});

// Mirrors Stencil's hydrate build, which shares one accessor between a prop and its attribute name, or the
// key `undefined` when the compiler omits it.
const hydratedElement = (members: [string, string | undefined][]) => {
  const el = Object.create({ onclick: null, onchange: null });
  for (const [prop, attribute] of members) {
    const descriptor = { get: () => undefined, set: () => {}, configurable: true, enumerable: true };
    Object.defineProperty(el, prop, descriptor);
    Object.defineProperty(el, String(attribute), descriptor);
  }
  return el;
};

describe('getDeclaredOnPropAttributes', () => {
  it('should map a lowercase on* prop to itself', () => {
    expect(getDeclaredOnPropAttributes(hydratedElement([['online', undefined]]))).toEqual({ online: 'online' });
  });

  it('should map a camelCase on* prop to its dash-case attribute', () => {
    const el = hydratedElement([['onGestureStart', 'on-gesture-start']]);

    expect(getDeclaredOnPropAttributes(el)).toEqual({ onGestureStart: 'on-gesture-start' });
  });

  it('should map an on* prop to a custom attribute name', () => {
    expect(getDeclaredOnPropAttributes(hydratedElement([['online', 'status']]))).toEqual({ online: 'status' });
  });

  it('should leave out a camelCase on* prop without an attribute', () => {
    const el = hydratedElement([
      ['onGestureStart', undefined],
      ['online', undefined],
    ]);

    expect(getDeclaredOnPropAttributes(el)).toEqual({ online: 'online' });
  });

  it('should leave out an on* prop whose attribute is an event handler', () => {
    const el = hydratedElement([
      ['onclick', undefined],
      ['ongesturestart', undefined],
      ['onFoo', 'onchange'],
    ]);

    expect(getDeclaredOnPropAttributes(el)).toEqual({});
  });

  it('should ignore non-on* props and plain own properties', () => {
    const el = hydratedElement([['first', undefined]]);
    el.onFake = 'set by the app';

    expect(getDeclaredOnPropAttributes(el)).toEqual({});
  });
});
