import { defineComponent, useSlots, compile, createSSRApp, type SetupContext } from 'vue';
import { type LooseRequired } from '@vue/shared';
import { type InputProps } from './types';

/**
 * these types are defined by a Stencil hydrate app so we have to copy the minimal types here
 */
interface RenderToStringOptions {
  fullDocument?: boolean;
  serializeShadowRoot?: boolean;
  prettyHtml?: boolean;
  /** @deprecated use `beforeSsr` — kept for v4/v5 compatibility */
  beforeHydrate?: (document: Document) => void | Promise<void>;
}
type RenderToString = (html: string, options: RenderToStringOptions) => Promise<{ html: string | null }>;

interface StencilSSRComponentOptions {
  tagName: string;
  hydrateModule: Promise<{
    renderToString: RenderToString;
    setTagTransformer?: (transformer: (tag: string) => string) => void;
    transformTag?: (tag: string) => string;
  }>;
  props?: Record<string, [any, string?]>;
  getTagTransformer?: () => ((tag: string) => string) | undefined;
}

/**
 * returns true if the value is a primitive, e.g. string, number, boolean
 * @param value - the value to check
 * @returns true if the value is a primitive, false otherwise
 */
function isPrimitive(value: any) {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
}

/**
 * escapes a value for use inside a double-quoted HTML attribute
 * @param value - the raw attribute value
 * @returns the escaped value
 */
const escapeAttribute = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

type NodeTransform = NonNullable<NonNullable<Parameters<typeof compile>[1]>['nodeTransforms']>[number];

/**
 * the parts of a Vue compiler AST node used by `keepTemplateStatic`; the type values
 * are `NodeTypes` and `ElementTypes` from `@vue/compiler-core`
 */
interface TemplateNode {
  type: number;
  tag?: string;
  tagType?: number;
  props?: { type: number }[];
  children?: TemplateNode[];
  content?: string;
  loc: unknown;
}
const ELEMENT_NODE = 1;
const TEXT_NODE = 2;
const COMMENT_NODE = 3;
const ATTRIBUTE_NODE = 6;
const DIRECTIVE_NODE = 7;
const PLAIN_ELEMENT = 0;
const COMPONENT_ELEMENT = 1;
const TEMPLATE_ELEMENT = 3;

/**
 * compiler transform that keeps the hydrate HTML static. It runs on each parent before
 * its children are transformed, so it can:
 * - drop Vue directives (`:attr`, `@event`, `v-*`, `#slot`), as nothing in Stencil's
 *   output is meant to be one and user data can reach attribute values
 * - turn `<style>` into `<component is="style">`, since Vue strips <style> tags
 * - restore the encoded `{` in style text and comments, which Vue doesn't decode
 * @param node - the node whose children to process
 */
function keepTemplateStatic(node: TemplateNode) {
  for (const child of node.children ?? []) {
    if (child.type === COMMENT_NODE) {
      child.content = child.content?.replace(/&#123;/g, '{');
    }

    if (child.type !== ELEMENT_NODE) {
      continue;
    }

    child.props = child.props?.filter((prop) => prop.type !== DIRECTIVE_NODE);

    // the parser marks `<template v-if>` and the like as Vue templates before the
    // directives are dropped, so treat it as the plain element it now is
    if (child.tagType === TEMPLATE_ELEMENT) {
      child.tagType = PLAIN_ELEMENT;
    }

    if (child.tag === 'style') {
      child.tag = 'component';
      child.tagType = COMPONENT_ELEMENT;
      child.props?.push({
        type: ATTRIBUTE_NODE,
        name: 'is',
        nameLoc: child.loc,
        value: { type: TEXT_NODE, content: 'style', loc: child.loc },
        loc: child.loc,
      } as { type: number });
      for (const text of child.children ?? []) {
        if (text.type === TEXT_NODE) {
          text.content = text.content?.replace(/&#123;/g, '{');
        }
      }
    }
  }
}

export function defineStencilSSRComponent<Props, VModelType = string | number | boolean>(
  options: StencilSSRComponentOptions
) {
  return defineComponent<Props & InputProps<VModelType>>({
    async setup(props: LooseRequired<Readonly<{}> & Readonly<{}> & {}>, context: SetupContext) {
      /**
       * resolve light dom into a string
       */
      const slots = useSlots();
      let renderedLightDom = '';
      if (typeof slots.default === 'function') {
        const ssrLightDom = createSSRApp({ render: () => slots.default!() });
        const { renderToString: vueRenderToString } = await import('vue/server-renderer');
        renderedLightDom = await vueRenderToString(ssrLightDom, { context });
      }

      /**
       * compose element props into a string; complex (non-primitive) props are banked
       * and applied via beforeHydrate so they never need to be attribute-serialized
       */
      let stringProps = '';
      const complexProps: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(props)) {
        if (typeof value === 'undefined') {
          continue;
        }

        if (!isPrimitive(value)) {
          complexProps[key] = value;
          continue;
        }

        if (typeof value === 'boolean' && value === false) {
          continue;
        }

        const propName = options.props?.[key]?.[1] ?? key;
        const propValue = typeof value === 'boolean' ? '"true"' : `"${escapeAttribute(String(value))}"`;
        stringProps += ` ${propName}=${propValue}`;
      }

      /**
       * transform component into Declarative Shadow DOM by lazy loading the hydrate module
       */
      const hydrateModule = await options.hydrateModule;

      // Sync the tag transformer with the hydrate module if provided
      if (options.getTagTransformer) {
        const tagTransformer = options.getTagTransformer();
        if (tagTransformer && hydrateModule.setTagTransformer) {
          hydrateModule.setTagTransformer(tagTransformer);
        }
      }

      // Use the hydrate module's transformTag if available, otherwise use the tag as-is
      const transformedTagName = hydrateModule.transformTag
        ? hydrateModule.transformTag(options.tagName)
        : options.tagName;
      const toSerialize = `<${transformedTagName}${stringProps}>${renderedLightDom}</${transformedTagName}>`;
      const { renderToString } = hydrateModule;
      const { html } = await renderToString(toSerialize, {
        fullDocument: false,
        serializeShadowRoot: true,
        ...(Object.keys(complexProps).length > 0 && {
          beforeHydrate: (doc: Document) => {
            const el = doc.querySelector(transformedTagName) as any;
            if (el) {
              for (const [propName, value] of Object.entries(complexProps)) {
                el[propName] = value;
              }
            }
          },
        }),
      });

      if (!html) {
        throw new Error(`'${options.tagName}' component did not render anything.`);
      }

      return compile(
        html
          /**
           * the HTML holds user data (prop values, slot text) that must not run as
           * template code, so encode `{` to stop Vue finding `{{ }}` interpolations;
           * Vue decodes the entity back to `{` when it renders the text
           */
          .replace(/\{/g, '&#123;'),
        {
          comments: true,
          isCustomElement: (tag) => tag === transformedTagName || tag === options.tagName,
          nodeTransforms: [keepTemplateStatic as unknown as NodeTransform],
        }
      );
    },
    props: Object.entries(options.props || {}).reduce(
      (acc, [key, value]) => {
        acc[key] = value[0];
        return acc;
      },
      {} as Record<string, Function | Object | Number | String>
    ),
    /**
     * the template tags can be arbitrary as they will be replaced with above compiled template
     */
    template: '<div></div>',
  });
}
