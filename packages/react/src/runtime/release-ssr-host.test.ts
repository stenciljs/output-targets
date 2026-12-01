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
  let readyState: DocumentReadyState;
  beforeEach(() => {
    readyState = 'loading';
    vi.spyOn(document, 'readyState', 'get').mockImplementation(() => readyState);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('appends the end marker to a server-rendered host while the document is loading', () => {
    const elm = host('<my-cmp s-id="2"><span>Slotted</span></my-cmp>');
    releaseSsrHost(elm);
    expect(elm.innerHTML).toBe('<span>Slotted</span><!--e.2-->');
  });

  it('does nothing for a host that was not server-rendered', () => {
    const elm = host('<my-cmp><span>Slotted</span></my-cmp>');
    releaseSsrHost(elm);
    expect(elm.innerHTML).toBe('<span>Slotted</span>');
  });

  it('does nothing once the document has loaded, as the parse gate has released every host', () => {
    readyState = 'interactive';
    const elm = host('<my-cmp s-id="2"><span>Slotted</span></my-cmp>');
    releaseSsrHost(elm);
    expect(elm.innerHTML).toBe('<span>Slotted</span>');
  });

  it('does not add a second marker', () => {
    const elm = host('<my-cmp s-id="2"><span>Slotted</span><!--e.2-->\n  </my-cmp>');
    releaseSsrHost(elm);
    releaseSsrHost(elm);
    expect(elm.innerHTML).toBe('<span>Slotted</span><!--e.2-->\n  ');
  });

  it('still appends its own marker when the last child is a marker for a different id', () => {
    const elm = host('<my-cmp s-id="2"><span>Slotted</span><!--e.1--></my-cmp>');
    releaseSsrHost(elm);
    expect(elm.innerHTML).toBe('<span>Slotted</span><!--e.1--><!--e.2-->');
  });
});

describe('createComponent ssrEndMarker', () => {
  const ssrHtml = '<my-ssr-cmp s-id="2"><span>Slotted</span></my-ssr-cmp>';

  beforeEach(() => {
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    // React warns about the server-only `s-id` attribute; not what's under test
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const hydrate = async (ssrEndMarker?: boolean) => {
    const MyCmp = createComponent({
      tagName: 'my-ssr-cmp',
      elementClass: HTMLElement as any,
      react: React,
      events: {},
      defineCustomElement: () => {},
      ssrEndMarker,
    });
    const container = document.createElement('div');
    container.innerHTML = ssrHtml;
    document.body.appendChild(container);
    let root: Root;
    await act(async () => {
      root = hydrateRoot(container, React.createElement(MyCmp, null, React.createElement('span', null, 'Slotted')));
    });
    const html = container.firstElementChild!.innerHTML;
    await act(async () => root.unmount());
    container.remove();
    return html;
  };

  it('adds the end marker to the hydrated host when set', async () => {
    expect(await hydrate(true)).toBe('<span>Slotted</span><!--e.2-->');
  });

  it('leaves the host alone when not set (Stencil v4)', async () => {
    expect(await hydrate()).toBe('<span>Slotted</span>');
  });
});
