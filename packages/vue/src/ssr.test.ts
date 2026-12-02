import { afterEach, describe, expect, it } from 'vitest';
import { createSSRApp, h, type Component } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { defineStencilSSRComponent } from './ssr';

// stands in for a Stencil hydrate module: echoes back the host markup it is given,
// so the test sees exactly what the wrapper sent to Stencil
const hydrateModule = Promise.resolve({
  renderToString: async (html: string) => ({ html }),
});

const MyButton = defineStencilSSRComponent<{ rel?: string }>({
  tagName: 'my-button',
  hydrateModule,
  props: { rel: [String, 'rel'] },
}) as Component;

// a hydrate module that serializes a shadow root with styles
const styledHydrateModule = Promise.resolve({
  renderToString: async (html: string) => ({
    html: html.replace(
      /^(<my-styled[^>]*>)/,
      '$1<template shadowrootmode="open"><style>:host{display:block} .a{--b:{{c}}}</style></template>'
    ),
  }),
});

const MyStyled = defineStencilSSRComponent<{}>({
  tagName: 'my-styled',
  hydrateModule: styledHydrateModule,
}) as Component;

// renders `href` onto an inner link the way Stencil does, escaping only `&` and `"`
const linkHydrateModule = Promise.resolve({
  renderToString: async (html: string) => ({
    html: html.replace(
      /^<my-link href="([^"]*)">/,
      '<my-link href="$1"><template shadowrootmode="open"><style>a{color:red}</style><a href="$1"></a></template>'
    ),
  }),
});

const MyLink = defineStencilSSRComponent<{ href?: string }>({
  tagName: 'my-link',
  hydrateModule: linkHydrateModule,
  props: { href: [String, 'href'] },
}) as Component;

const render = (props: Record<string, unknown>) => renderToString(createSSRApp({ render: () => h(MyButton, props) }));

describe('defineStencilSSRComponent()', () => {
  afterEach(() => {
    delete (globalThis as any).__ssrPwned;
  });

  it('renders a prop value containing quotes as one attribute', async () => {
    const html = await render({ rel: 'say "hi"' });

    expect(html).toContain('rel="say &quot;hi&quot;"');
  });

  it('does not evaluate a prop value that breaks out of its attribute', async () => {
    const payload = `x" :data-x="$emit.constructor('globalThis.__ssrPwned = true')()" y="`;

    const html = await render({ rel: payload });

    expect((globalThis as any).__ssrPwned).toBeUndefined();
    expect(html).not.toMatch(/\sdata-x=/);
  });

  it('does not evaluate a prop value that contains a style tag', async () => {
    const payload = "<style :title='$emit.constructor(`globalThis.__ssrPwned = true`)()'";

    const html = await render({ rel: payload });

    expect((globalThis as any).__ssrPwned).toBeUndefined();
    expect(html).not.toMatch(/\stitle=/);
  });

  it('does not evaluate a style tag that Stencil renders into the shadow root', async () => {
    const payload = "x<style :title='$emit.constructor(`globalThis.__ssrPwned = true`)()'";

    const html = await renderToString(createSSRApp({ render: () => h(MyLink, { href: payload }) }));

    expect((globalThis as any).__ssrPwned).toBeUndefined();
    expect(html).not.toMatch(/\stitle=/);
  });

  it('renders template syntax in slot text as literal text', async () => {
    const name = `{{ $emit.constructor('globalThis.__ssrPwned = true')() }}`;

    const html = await renderToString(createSSRApp({ render: () => h(MyButton, null, () => name) }));

    expect((globalThis as any).__ssrPwned).toBeUndefined();
    expect(html).toContain(`{{ $emit.constructor(&#39;globalThis.__ssrPwned = true&#39;)() }}`);
  });

  it('renders component styles that contain template syntax', async () => {
    const html = await renderToString(createSSRApp({ render: () => h(MyStyled, null, () => 'Label') }));

    expect(html).toContain('<style>:host{display:block} .a{--b:{{c}}}</style>');
    expect(html).toContain('</template><!--[-->Label<!--]--></my-styled>');
  });

  it('renders Vue syntax in Stencil output as plain markup', async () => {
    const DirectiveOutput = defineStencilSSRComponent<{}>({
      tagName: 'my-raw',
      hydrateModule: Promise.resolve({
        renderToString: async () => ({
          html: '<my-raw><template v-if="false"><b :title="1">kept</b></template><!-- a{b} --></my-raw>',
        }),
      }),
    }) as Component;

    const html = await renderToString(createSSRApp({ render: () => h(DirectiveOutput) }));

    expect(html).toBe('<my-raw><template><b>kept</b></template><!-- a{b} --></my-raw>');
  });

  it('keeps attributes passed by the parent on the host element', async () => {
    const html = await renderToString(createSSRApp({ render: () => h(MyStyled, { class: 'primary', id: 'save' }) }));

    expect(html).toMatch(/^<my-styled class="primary" id="save"><template shadowrootmode="open"><style>/);
  });
});
