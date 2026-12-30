// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createComponent } from './create-component';

// Node resolves `@lit/react` to its SSR build, which never sets properties on
// the element, so load the browser build instead.
vi.mock('@lit/react', () => import('../../node_modules/@lit/react/index.js'));

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

class MyElement extends HTMLElement {
  label?: string;
  online?: string;
}
for (const prop of ['label', 'online']) {
  Object.defineProperty(MyElement.prototype, prop, { value: undefined, writable: true });
}
if (!customElements.get('my-element')) {
  customElements.define('my-element', MyElement);
}

const MyComponent = createComponent<MyElement>({
  defineCustomElement: () => {},
  tagName: 'my-element',
  elementClass: MyElement,
  react: React,
  events: { onMyChange: 'myChange' },
});

describe('createComponent in the DOM', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const render = (props: Record<string, unknown>) => {
    act(() => root.render(React.createElement(MyComponent, props as any)));
    return container.querySelector('my-element')!;
  };

  it('does not write a spread innerHTML prop into the element', () => {
    const el = render({ innerHTML: '<img src="x" onerror="alert(1)">' });

    expect(el).not.toBeNull();
    expect(el.querySelector('img')).toBeNull();
  });

  it('does not replace the element with a spread outerHTML prop', () => {
    render({ outerHTML: '<img src="x" onerror="alert(1)">' });

    expect(container.querySelector('my-element')).not.toBeNull();
    expect(container.querySelector('img')).toBeNull();
  });

  it('does not turn a spread string on* prop into an inline handler attribute', () => {
    const el = render({ ONCLICK: 'alert(1)', onMouseOver: 'alert(1)' });

    expect(el.hasAttribute('onclick')).toBe(false);
    expect(el.hasAttribute('onmouseover')).toBe(false);
  });

  it("still sets the component's own properties on the element", () => {
    const el = render({ label: '<b>hi</b>' }) as MyElement;

    expect(el.label).toBe('<b>hi</b>');
    expect(el.querySelector('b')).toBeNull();
  });

  it('still renders markup passed through dangerouslySetInnerHTML', () => {
    const el = render({ dangerouslySetInnerHTML: { __html: '<b>hi</b>' } });

    expect(el.querySelector('b')?.textContent).toBe('hi');
  });

  it('still sets a declared property whose name starts with on', () => {
    const el = render({ online: 'yes' }) as MyElement;

    expect(el.online).toBe('yes');
  });

  it('still calls a function passed for an event', () => {
    const calls: string[] = [];
    const el = render({ onMyChange: (e: Event) => calls.push(e.type) });

    el.dispatchEvent(new Event('myChange'));

    expect(calls).toEqual(['myChange']);
  });

  it('removes the event listener when the handler is cleared with undefined', () => {
    const calls: string[] = [];
    render({ onMyChange: (e: Event) => calls.push(e.type) });
    const el = render({ onMyChange: undefined });

    el.dispatchEvent(new Event('myChange'));

    expect(calls).toEqual([]);
  });

  it('removes the event listener when the handler is cleared with null', () => {
    const calls: string[] = [];
    render({ onMyChange: (e: Event) => calls.push(e.type) });
    const el = render({ onMyChange: null });

    el.dispatchEvent(new Event('myChange'));

    expect(calls).toEqual([]);
  });
});
