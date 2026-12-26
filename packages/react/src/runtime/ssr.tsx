import type { EventName, ReactWebComponent, WebComponentProps } from '@lit/react';
import React, { Component, Fragment, JSXElementConstructor, ReactNode } from 'react';
import { stringifyCSSProperties } from 'react-style-stringify';

import {
  createComponent as createComponentWrapper,
  StencilReactComponent,
  withoutUnsafeProps,
} from './create-component.js';
import { possibleStandardNames } from './constants.js';

const LOG_PREFIX = '[react-output-target]';

// A key value map matching React prop names to event names.
type EventNames = Record<string, EventName | string>;

export type { ReactWebComponent, WebComponentProps } from '@lit/react';

export type SerializeShadowRootOptions =
  | 'declarative-shadow-dom'
  | 'scoped'
  | {
      'declarative-shadow-dom'?: string[];
      scoped?: string[];
      default: 'declarative-shadow-dom' | 'scoped';
    }
  | boolean;

/**
 * these types are defined by a Stencil hydrate app so we have to copy the minimal types here
 */
export interface RenderToStringOptions {
  fullDocument?: boolean;
  prettyHtml?: boolean;
  /**
   * Configure how Stencil serializes the components shadow root.
   * - If set to `declarative-shadow-dom` the component will be rendered within a Declarative Shadow DOM.
   * - If set to `scoped` Stencil will render the contents of the shadow root as a `scoped: true` component
   *   and the shadow DOM will be created during client-side hydration.
   * - Alternatively you can mix and match the two by providing an object with `declarative-shadow-dom` and `scoped` keys,
   * the value arrays containing the tag names of the components that should be rendered in that mode.
   *
   * Examples:
   * - `{ 'declarative-shadow-dom': ['my-component-1', 'another-component'], default: 'scoped' }`
   * Render all components as `scoped` apart from `my-component-1` and `another-component`
   * -  `{ 'scoped': ['an-option-component'], default: 'declarative-shadow-dom' }`
   * Render all components within `declarative-shadow-dom` apart from `an-option-component`
   * - `'scoped'` Render all components as `scoped`
   * - `false` disables shadow root serialization
   *
   * *NOTE* `true` has been deprecated in favor of `declarative-shadow-dom` and `scoped`
   * @default 'declarative-shadow-dom'
   */
  serializeShadowRoot?: SerializeShadowRootOptions;
  /**
   * Render into one long-lived window instead of creating one for every call, so the SSR runtime
   * and components are set up once. Stencil v5+ only (see {@link HydrateModule.resetReusableWindows}).
   */
  reuseWindow?: boolean;
  /** @deprecated use `beforeSsr` — kept for v4/v5 compatibility */
  beforeHydrate?: (document: Document) => void | Promise<void>;
}
export interface HydrateStyleElement {
  id?: string;
  href?: string | null;
  content?: string;
}

type RenderToString = (
  html: string,
  options: RenderToStringOptions
) => Promise<{ html: string | null; styles: HydrateStyleElement[] }>;

export type HydrateModule = {
  renderToString: RenderToString;
  transformTag: (tagName: string) => string;
  setTagTransformer: (transformer: (tagName: string) => string) => void;
  /**
   * Exported by SSR modules that support the `reuseWindow` render option (Stencil v5+). Its
   * presence is how we detect that support: older modules don't have it.
   */
  resetReusableWindows?: () => void;
};

/**
 * Whether an SSR module supports the `reuseWindow` render option.
 * @param hydrateModule the SSR module
 * @returns true for Stencil v5+ SSR modules
 */
const supportsReuseWindow = (hydrateModule: HydrateModule) => typeof hydrateModule.resetReusableWindows === 'function';
interface CreateComponentForServerSideRenderingOptions {
  tagName: string;
  properties: Record<string, string>;
  renderToString: RenderToString;
  serializeShadowRoot?: SerializeShadowRootOptions;
  transformTag?: (tagName: string) => string;
  /**
   * Pass `reuseWindow: true` to `renderToString`. Every Stencil component renders with its own
   * `renderToString` call, so setting the SSR runtime up once instead of per call is a large share
   * of each render.
   */
  reuseWindow?: boolean;
}

// Marks SSR components so `resolveType` can serialize nested ones shallowly.
const stencilSsrOptions = Symbol('stencil-react-ssr-options');
type ShallowComponentOptions = {
  tagName: string;
  properties: Record<string, string>;
  transformTag?: (tag: string) => string;
};
type MarkedSsrComponent = { [stencilSsrOptions]: ShallowComponentOptions };

type AttributeValue = string | number | boolean | Record<string, unknown>;

// Ties an element in the HTML passed to Stencil to its complex props, which `beforeHydrate` assigns.
const complexPropsAttribute = 'data-stencil-react-props';
const complexPropsMarker = new RegExp(` ${complexPropsAttribute}="\\d+"`, 'g');

// What one Stencil render collects from the props of its host and of the Stencil children in its light DOM.
interface SerializationContext {
  // complex props by the value of their element's `complexPropsAttribute`
  complexProps: Map<string, Record<string, unknown>>;
  // `attributesToProps` from `html-react-parser`, which is only imported on the server
  attributesToProps: typeof import('html-react-parser').attributesToProps;
}

// Names go into the HTML unescaped, so a space, quote or `>` could add attributes or markup.
const isValidAttributeName = (name: string) => /^[^\s\0"'<>\/=]+$/.test(name);

// Splits props into attribute values (primitives, `style`) keyed by attribute name and complex
// values, which `context` keeps for `beforeHydrate`; their element gets a `complexPropsAttribute`
// with their id. `false` is dropped.
const splitProps = (
  props: Record<string, unknown>,
  properties: Record<string, string>,
  context: SerializationContext
) => {
  const attributes: Record<string, AttributeValue> = {};
  const complexProps: Record<string, unknown> = {};
  // Complex values go to `beforeHydrate`, so only primitive `on*` values can become handlers.
  const safeProps = withoutUnsafeProps(props, (name) => Object.hasOwn(properties, name) || !isPrimitive(props[name]));
  for (const [key, value] of Object.entries(safeProps)) {
    if (typeof value === 'boolean' && value === false) {
      continue;
    }
    // A declared prop uses its Stencil attribute name, even if it shares a name with a standard HTML
    // prop (e.g. `maxLength` is `max-length`, not `maxlength`), or Stencil won't set the prop.
    const attributeName = properties[key] || possibleStandardNames[key as keyof typeof possibleStandardNames] || key;
    if (!isValidAttributeName(attributeName)) {
      continue;
    }
    if (key === 'style' && typeof value === 'object' && value) {
      attributes[attributeName] = value as Record<string, unknown>;
      continue;
    }
    if (isPrimitive(value)) {
      attributes[attributeName] = value;
    } else {
      complexProps[key] = value;
    }
  }
  if (Object.keys(complexProps).length > 0) {
    const id = String(context.complexProps.size);
    context.complexProps.set(id, complexProps);
    attributes[complexPropsAttribute] = id;
  }
  return attributes;
};

const isStencilSsrComponent = (type: unknown): type is MarkedSsrComponent =>
  typeof type === 'function' && stencilSsrOptions in type;

// Parents only need nested Stencil children as tags with their attributes; their complex props go
// through `context`. Rendering them fully here ran each child once per ancestor level; the child
// renders itself once as a real child.
const createShallowComponent =
  (options: ShallowComponentOptions, context: SerializationContext) =>
  ({ children, ...props }: { children?: ReactNode } & Record<string, unknown>) => {
    const attributes = splitProps(props, options.properties, context);
    // React only accepts a `style` object, but callers without type checks can pass a string
    if (typeof attributes.style === 'string') {
      attributes.style = context.attributesToProps({ style: attributes.style }).style ?? {};
    }
    const transformTag = options.transformTag ?? hydrateModuleCache?.transformTag;
    const tagName = transformTag ? transformTag(options.tagName) : options.tagName;
    return React.createElement(tagName, { ...attributes, suppressHydrationWarning: true }, children);
  };

type StencilProps<I extends HTMLElement> = WebComponentProps<I>;

// Definition comes from React but is not exported or part of the types package
// see https://github.com/facebook/react/blob/372ec00c0384cd2089651154ea7c67693ee3f2a5/packages/react/src/ReactLazy.js#L46
type LazyComponent<T, P> = {
  $$typeof: symbol | number;
  _payload: P;
  _init: (payload: P) => T;
};

type ReactNodeExtended =
  | ReactNode
  | Component<any, any, any>
  | LazyComponent<any, any>
  | ((props: any, deprecatedLegacyContext?: any) => ReactNode);

type ParseHTML = typeof import('html-react-parser').htmlToDOM;
type ParsedNode = ReturnType<ParseHTML>[number];
type ParsedElement = import('html-react-parser').Element;

const isParsedElement = (node: ParsedNode): node is ParsedElement => 'name' in node && 'attribs' in node;

/**
 * Split a component rendered with `renderToString({ fullDocument: false })` into its parts. The
 * fragment is parsed (so quotes, comments and `<` in attribute values are handled) and the parts
 * are sliced from the original string, so they keep Stencil's markup exactly.
 *
 * Stencil v5 starts a fragment with the `<style>`s its scoped components need (e.g. a scoped
 * child in the light DOM); those are skipped, as they're also in the results' `styles` and each
 * nested Stencil component renders its own.
 *
 * @param rendered - the fragment
 * @param tagNames - the tag names the component may have been rendered with
 * @param parseHTML - `htmlToDOM` from `html-react-parser`, which is only imported on the server
 * @returns the component's own HTML, its light DOM (when it has no shadow root), its
 * declarative shadow root (if any)
 */
export const splitRenderedComponent = (rendered: string, tagNames: string[], parseHTML: ParseHTML) => {
  // `htmlToDOM` passes its options to the `DomHandler` too, which records where each node is
  const indices = { withStartIndices: true, withEndIndices: true } as Parameters<ParseHTML>[1];
  const nodes = parseHTML(rendered, indices);
  const host = nodes.find((node): node is ParsedElement => isParsedElement(node) && tagNames.includes(node.name));
  if (!host) {
    throw new Error(`Could not find <${tagNames[0]}> in the HTML returned from renderToString`);
  }
  const source = (from: ParsedNode[]) =>
    from.length === 0 ? '' : rendered.slice(from[0].startIndex!, from[from.length - 1].endIndex! + 1);

  const html = source([host]);

  // the shadow root is the host's first element child
  const firstElement = (host.children as ParsedNode[]).find(isParsedElement);
  if (firstElement?.name !== 'template' || firstElement.attribs.shadowrootmode !== 'open') {
    return { html, lightDom: source(host.children as ParsedNode[]), template: undefined };
  }
  return {
    html,
    lightDom: undefined,
    template: {
      delegatesFocus: 'shadowrootdelegatesfocus' in firstElement.attribs,
      content: source(firstElement.children as ParsedNode[]),
    },
  };
};

/**
 * Escape a value for a double-quoted HTML attribute.
 * @param value - the attribute value
 * @returns the escaped value
 */
const escapeAttribute = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

/**
 * returns true if the value is a primitive, e.g. string, number, boolean
 * @param value - the value to check
 * @returns true if the value is a primitive, false otherwise
 */
const isPrimitive = (value: unknown): value is string | number | boolean =>
  typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';

/**
 * returns true if the value is empty, e.g. null or undefined
 * @param value - the value to check
 * @returns true if the value is empty, false otherwise
 */
const isEmpty = (value: unknown): value is null | undefined => value === null || value === undefined;

/**
 * returns true if the value is iterable, e.g. an array
 * @param value - the value to check
 * @returns true if the value is iterable, false otherwise
 */
const isIterable = (value: unknown): value is Iterable<ReactNode> => Array.isArray(value);

/**
 * returns true if the value is a JSX class element constructor
 * @param value - the value to check
 * @returns true if the value is a JSX class element constructor, false otherwise
 */
const isJSXClassElementConstructor = (
  value: unknown
): value is Exclude<JSXElementConstructor<any>, (props: any, legacyContext: any) => any> =>
  !!value && /^\s*class\s+/.test(value.toString());

/**
 * returns true if the value is a lazy exotic component
 * @param value - the value to check
 * @returns true if the value is a lazy exotic component, false otherwise
 */
const isLazyExoticComponent = (value: unknown): value is LazyComponent<any, any> =>
  !!value && typeof value === 'object' && '_payload' in value;

/**
 * Returns true if the value is a React exotic component that react-dom/server handles
 * natively (forwardRef or memo). These must NOT be called directly as their render
 * functions use hooks, which are illegal outside of React's renderer.
 *
 * - React.forwardRef → { $$typeof: Symbol(react.forward_ref), render }
 * - React.memo       → { $$typeof: Symbol(react.memo), type, compare }
 *
 * We require $$typeof to be present to avoid false-positives on plain objects
 * that happen to have a 'render' or 'type' key.
 */
const isNativelyRenderedExotic = (
  value: unknown
): value is React.ForwardRefExoticComponent<any> | React.MemoExoticComponent<any> =>
  !!value &&
  typeof value === 'object' &&
  '$$typeof' in value &&
  ('render' in value || ('type' in value && 'compare' in value));

/**
 * Transform a React component into a Stencil component for server side rendering. This logic is executed
 * by a React framework e.g. Next.js in an Node.js environment. The function will:
 *
 *   - serialize the component (including the Light DOM) into a string (see `toSerializeWithChildren`)
 *   - transform the string with the Stencil component into a Declarative Shadow DOM component
 *   - parse the declarative shadow DOM component back into a React component
 *   - return the React component
 *
 * Note: this code should only be loaded on the server side, as it uses heavy Node.js dependencies,
 * e.g. `react-dom/server`, `html-react-parser` as well as the hydrate module, that when loaded on
 * the client side would increase the bundle size.
 */
const createComponentForServerSideRendering = <I extends HTMLElement, E extends EventNames = {}>(
  options: CreateComponentForServerSideRenderingOptions
) => {
  return (async ({ children, ...props }: StencilProps<I> = {}) => {
    /**
     * ensure we only run on server
     */
    if (!('process' in globalThis) || typeof window !== 'undefined') {
      throw new Error('`createComponentForServerSideRendering` can only be run on the server');
    }

    /**
     * `html-react-parser` is a Node.js dependency so we should make sure to only import it when
     * run on the server and when needed.
     */
    const { default: parse, htmlToDOM, attributesToProps } = await import('html-react-parser');
    const typedParse = parse as unknown as typeof parse.default;
    const context: SerializationContext = { complexProps: new Map(), attributesToProps };

    /**
     * compose element props into a string; complex (non-primitive) props are banked
     * and applied via beforeHydrate; they never need to be attribute-serialized
     */
    const attributes = splitProps(props, options.properties, context);
    let stringProps = '';
    for (const [attributeName, value] of Object.entries(attributes)) {
      const serialized = typeof value === 'object' ? stringifyCSSProperties(value) : value;
      stringProps += ` ${attributeName}="${escapeAttribute(String(serialized))}"`;
    }

    /**
     * Attempt to serialize the components light DOM as it may have an impact on how the Stencil
     * component is being serialized. For example a Stencil component may render certain elements
     * if its light DOM contains other elements.
     */
    let serializedChildren = '';
    const transformedTagName = options.transformTag ? options.transformTag(options.tagName) : options.tagName;
    const toSerialize = `<${transformedTagName}${stringProps} suppressHydrationWarning="true">`;
    const originalConsoleError = console.error;
    try {
      // Ignore potential console errors during serialization (for example if a hook is used, which
      // is not allowed in SSR) as they are not relevant for the user and may cause confusion
      if (!process.env.STENCIL_SSR_DEBUG) {
        console.error = () => {};
      }
      const awaitedChildren = await resolveComponentTypes(children, context);
      const { renderToString } = await import('react-dom/server');
      serializedChildren = renderToString(awaitedChildren);
    } catch (err: unknown) {
      /**
       * if rendering the light DOM fails, we log a warning and continue to render the component
       */
      if (process.env.STENCIL_SSR_DEBUG) {
        const error = err instanceof Error ? err : new Error('Unknown error');
        console.warn(
          `${LOG_PREFIX} Failed to serialize light DOM for ${toSerialize.slice(0, -1)} />: ${
            error.message
          } - this may impact the hydration of the component`
        );
      }
    } finally {
      console.error = originalConsoleError;
    }

    const toSerializeWithChildren = `${toSerialize}${serializedChildren}</${transformedTagName}>`;

    const { html: renderedHtml, styles } = await options.renderToString(toSerializeWithChildren, {
      fullDocument: false,
      serializeShadowRoot: options.serializeShadowRoot ?? 'declarative-shadow-dom',
      ...(options.reuseWindow && { reuseWindow: true }),
      ...(context.complexProps.size > 0 && {
        beforeHydrate: (doc: Document) => {
          doc.querySelectorAll(`[${complexPropsAttribute}]`).forEach((el) => {
            Object.assign(el, context.complexProps.get(el.getAttribute(complexPropsAttribute)!));
            el.removeAttribute(complexPropsAttribute);
          });
        },
      }),
    });

    if (!renderedHtml) {
      throw new Error('No HTML returned from renderToString');
    }

    // `beforeHydrate` doesn't reach the markers in `<template>` content, which isn't part of the
    // document, nor in `<noscript>`, whose content Stencil parses as text
    const unmarkedHtml = context.complexProps.size > 0 ? renderedHtml.replace(complexPropsMarker, '') : renderedHtml;
    const { html, lightDom, template } = splitRenderedComponent(
      unmarkedHtml,
      [transformedTagName, options.tagName],
      htmlToDOM
    );
    const isShadowComponent = template !== undefined;
    const delegatesFocus = !!template?.delegatesFocus;
    const hydrationComment = '<!--r.1-->';
    const templateContent = template?.content ?? '';

    /**
     * Parse the string back into a React component
     */
    const StencilElement = () =>
      typedParse(html, {
        transform(reactNode, domNode) {
          /**
           * only render the component we have been serializing before
           */
          if ('name' in domNode && (domNode.name === transformedTagName || domNode.name === options.tagName)) {
            const props = (reactNode as any).props;
            /**
             * remove the outer tag (e.g. `transformedTagName`) so we only have the inner content
             */
            const CustomTag = `${transformedTagName}`;

            /**
             * if the component is not a shadow component we can render it with the light DOM only
             */
            if (!isShadowComponent) {
              const { children, ...customProps } = props || {};
              // exactly as Stencil rendered it: whitespace in a light DOM component can be content
              const __html = lightDom ?? '';

              const renderStyles =
                styles.length > 0 &&
                styles.map((style, index) => {
                  return (
                    <style
                      href={`stencil-${style.id || options.tagName}`}
                      key={style.id || index}
                      id={style.id}
                      precedence="stencil"
                      suppressHydrationWarning={true}
                      dangerouslySetInnerHTML={{ __html: style.content || '' }}
                    />
                  );
                });
              return (
                <Fragment>
                  {renderStyles}
                  <CustomTag {...customProps} suppressHydrationWarning={true} dangerouslySetInnerHTML={{ __html }} />
                </Fragment>
              );
            }

            /**
             * return original component with given props and `suppressHydrationWarning` flag and
             * set the template content based on our serialized Stencil component.
             */
            return (
              <CustomTag {...props} suppressHydrationWarning={true}>
                <template
                  // @ts-expect-error
                  shadowrootmode="open"
                  {...(delegatesFocus ? { shadowrootdelegatesfocus: '' } : {})}
                  suppressHydrationWarning={true}
                  dangerouslySetInnerHTML={{ __html: hydrationComment + templateContent }}
                ></template>
                {children}
              </CustomTag>
            );
          }

          return;
        },
      });

    return <StencilElement />;
  }) as unknown as ReactWebComponent<I, E>;
};

/**
 * Resolve the component types for server side rendering.
 *
 * It walks through all component children and resolves them, e.g. call `createComponentForServerSideRendering` to
 * create a React component which we can pass into `ReactDOMServer.renderToString`. This enables us to include
 * the Light DOM of a component as part of Stencils serialization process.
 *
 * @param children - the children to resolve
 * @param context - collects what the parent's Stencil render needs from the children
 * @returns the resolved children
 */
async function resolveComponentTypes(children: ReactNode, context: SerializationContext): Promise<ReactNode> {
  /**
   * If the children are a empty or a primitive we can return them directly
   * e.g. `Hello World` or `42` or `null`
   */
  if (isPrimitive(children) || isEmpty(children)) {
    return children;
  }

  /**
   * If the children are not iterable, make them an array
   */
  if (!isIterable(children)) {
    children = [children];
  }

  return Promise.all(
    Array.from(children).map(async (child) => {
      if (isPrimitive(child) || isEmpty(child)) {
        return child;
      }

      if (isIterable(child)) {
        return resolveComponentTypes(child, context);
      }

      // Only ReactElements have type and props properties
      if (!React.isValidElement(child)) {
        return child;
      }

      const { type, props } = child as React.ReactElement<object & { children: ReactNode }>;

      const resolvedType = await resolveType(type, props as any, context);

      // If resolveType returned a fully rendered React element (e.g. from an async Stencil SSR
      // component), return it directly — it is already the final output and must not be wrapped
      // back into a new element with itself as the `type`.
      if (React.isValidElement(resolvedType)) {
        return resolvedType;
      }

      return {
        ...child,
        props: {
          ...props,
          children: await resolveComponentTypes(props.children, context),
        },
        type: resolvedType,
      } as ReactNode;
    })
  );
}

// Resolve the component type to a primitive element type
const resolveType = async (
  type: string | React.JSXElementConstructor<any>,
  props: any,
  context: SerializationContext
): Promise<ReactNodeExtended> => {
  let resolvedType: ReactNodeExtended = null;

  if (isStencilSsrComponent(type)) {
    // Nested Stencil SSR component: emit its tag shallowly instead of running its hydrate pass.
    return createShallowComponent(type[stencilSsrOptions], context);
  }

  if (typeof type === 'string') {
    // Child is a primitive element like 'div'
    return type;
  } else if (isJSXClassElementConstructor(type)) {
    // Child is a Class Component
    const instance = new type(props, undefined);
    resolvedType = instance.render ? instance.render() : instance;
  } else if (isLazyExoticComponent(type)) {
    // Handle React Lazy Component and Next.js RSC module references.
    // React.lazy payload: { _status: -1, _result: promiseFn } → call _result() when uninitialized.
    // Next.js RSC reference: { _result: undefined, _init: fn } → call _init(payload) to resolve.
    // https://github.com/facebook/react/blob/main/packages/react/src/ReactLazy.js
    const payload = type._payload;
    let lazyComponent: any;
    if (typeof (type as any)._init === 'function' && payload._result === undefined) {
      // Next.js RSC module reference format: use _init to resolve the component
      const resolved = await (type as any)._init(payload);
      lazyComponent = resolved?.default ?? resolved;
    } else {
      const { default: def } =
        payload._status === -1 // Uninitialized = -1 so we need resolve the promise
          ? await payload._result()
          : payload._result;
      lazyComponent = def;
    }
    // Now resolve the actual component type of the lazy component
    resolvedType = await resolveType(lazyComponent, props, context);
  } else if (isNativelyRenderedExotic(type)) {
    // React.forwardRef and React.memo objects are handled natively by react-dom/server.
    // Calling their inner render/type functions directly violates React's hook rules.
    // Return the exotic object as-is; renderToString will render it correctly.
    return type;
  } else if (typeof type !== 'object') {
    // Child is a Function Component because React Server
    // Components can be a Promise we need to await it
    resolvedType = await type(props);
  }

  // Recursively resolve the component type until we have a primitive element type.
  // React.isValidElement narrows to ReactElement, giving `.type` as `string | JSXElementConstructor<any>`.
  // Exotic components return early above, so a valid element here still needs its type resolved.
  if (!isEmpty(resolvedType) && !isPrimitive(resolvedType) && React.isValidElement(resolvedType)) {
    resolvedType = await resolveType(resolvedType.type, props, context);
  }

  return resolvedType;
};

type CreateComponentForSSROptions<
  I extends HTMLElement,
  E extends EventNames = {},
  C = Omit<I, keyof HTMLElement>,
  R extends keyof C = never,
> = Omit<CreateComponentForServerSideRenderingOptions, 'renderToString' | 'transformTag'> & {
  hydrateModule: Promise<HydrateModule> | undefined;
  transformTag?: (tag: string) => string;
  getTagTransformer?: () => ((tag: string) => string) | undefined;
  clientModule?: StencilReactComponent<I, E, C, R>;
};

let hydrateModuleCache: HydrateModule | null = null;

/**
 * Defines a custom element and creates a React component for server side rendering.
 * @public
 */
export const createComponent = <
  I extends HTMLElement,
  E extends EventNames = {},
  C = Omit<I, keyof HTMLElement>,
  R extends keyof C = never,
>(
  options: CreateComponentForSSROptions<I, E, C, R>
): StencilReactComponent<I, E, C, R> => {
  /**
   * If we are running in the browser, we can use the `clientModule` function
   * to create a React component that can be used in the browser. This allows to import
   * a Stencil component from one source and have a browser and server version of the component.
   */
  if (typeof window !== 'undefined') {
    if (options.clientModule) {
      return options.clientModule;
    }
    // Fallback to createComponentWrapper if clientModule not provided (backward compatibility)
    if (createComponentWrapper) {
      return createComponentWrapper<I, E, C, R>({
        tagName: options.tagName,
        properties: options.properties,
      } as any) as unknown as StencilReactComponent<I, E, C, R>;
    }
  }

  /**
   * IIFE to lazy load the `createComponentForServerSideRendering` function while allowing
   * to return the correct type for the `ReactWebComponent`.
   *
   * Note: we want to lazy load the `./ssr` and `hydrateModule` modules to avoid
   * bundling them in the runtime and serving them in the browser.
   */
  const ServerComponent = (async (props: WebComponentProps<I>) => {
    if (!options.hydrateModule) {
      throw new Error(
        '`hydrateModule` is required when rendering a Stencil component on the server. ' +
          'This indicates a misconfiguration of the Stencil React output target.'
      );
    }
    let firstTime = false;
    if (!hydrateModuleCache) {
      hydrateModuleCache = await options.hydrateModule;
      firstTime = true;
    }
    const resolvedHydrateModule = hydrateModuleCache;

    if (options.getTagTransformer && firstTime) {
      const tagTransformer = options.getTagTransformer();
      if (tagTransformer) {
        resolvedHydrateModule.setTagTransformer(tagTransformer);
      }
    }
    options.transformTag = resolvedHydrateModule.transformTag;

    return createComponentForServerSideRendering<I, E>({
      renderToString: resolvedHydrateModule.renderToString,
      reuseWindow: supportsReuseWindow(resolvedHydrateModule),
      ...options,
    })(props as any);
  }) as unknown as StencilReactComponent<I, E, C, R> & MarkedSsrComponent;
  ServerComponent[stencilSsrOptions] = options;

  return ServerComponent;
};
