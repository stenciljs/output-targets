// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import React, { act } from 'react';
import { hydrateRoot, type Root } from 'react-dom/client';

import { createComponent, releaseSsrHost } from './create-component';

// lets `act` flush React's work in a non-React-Testing-Library environment
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const host = (html: string) => {
  const container = document.createElement('div');
  container.innerHTML = html;
  return container.firstElementChild!;
};

describe('releaseSsrHost', () => {
  it('sets `s-end` on a server-rendered host, leaving its children alone', () => {
    const elm = host('<my-cmp s-id="2"><span>Slotted</span></my-cmp>');
    releaseSsrHost(elm);
    expect(elm.hasAttribute('s-end')).toBe(true);
    expect(elm.innerHTML).toBe('<span>Slotted</span>');
  });

  it('does nothing for a host that was not server-rendered', () => {
    const elm = host('<my-cmp><span>Slotted</span></my-cmp>');
    releaseSsrHost(elm);
    expect(elm.hasAttribute('s-end')).toBe(false);
  });
});

describe('createComponent ssrEndMarker', () => {
  beforeEach(() => {
    // React warns about the server-only `s-id` attribute; not what's under test
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const MyCmp = (ssrEndMarker?: boolean) =>
    createComponent({
      tagName: 'my-ssr-cmp',
      elementClass: HTMLElement as any,
      react: React,
      events: {},
      defineCustomElement: () => {},
      ssrEndMarker,
    });

  const hydrate = async (ssrHtml: string, element: React.ReactElement) => {
    const container = document.createElement('div');
    container.innerHTML = ssrHtml;
    document.body.appendChild(container);
    let root: Root;
    await act(async () => {
      root = hydrateRoot(container, element);
    });
    const elm = container.firstElementChild!;
    const result = { released: elm.hasAttribute('s-end'), html: elm.innerHTML };
    await act(async () => root.unmount());
    container.remove();
    return result;
  };

  const ssrHtml = '<my-ssr-cmp s-id="2"><span>Slotted</span></my-ssr-cmp>';
  const slotted = React.createElement('span', null, 'Slotted');

  it('releases the hydrated host when set', async () => {
    expect(await hydrate(ssrHtml, React.createElement(MyCmp(true), null, slotted))).toEqual({
      released: true,
      html: '<span>Slotted</span>',
    });
  });

  it('leaves the host alone when not set (Stencil v4)', async () => {
    expect(await hydrate(ssrHtml, React.createElement(MyCmp(), null, slotted))).toEqual({
      released: false,
      html: '<span>Slotted</span>',
    });
  });

  it('stays released when React replaces a text child in the same commit', async () => {
    const Cmp = MyCmp(true);
    const App = () => {
      const [label, setLabel] = React.useState('Label');
      React.useLayoutEffect(() => setLabel('Changed'), []);
      return React.createElement(Cmp, null, label);
    };
    expect(await hydrate('<my-ssr-cmp s-id="2">Label</my-ssr-cmp>', React.createElement(App))).toEqual({
      released: true,
      html: 'Changed',
    });
  });
});
