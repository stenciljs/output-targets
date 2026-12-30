import type { CompilerJsDoc, ComponentCompilerEvent, ComponentCompilerProperty } from '@stencil/core/internal';

import { createComponentEventTypeImports, dashToPascalCase, formatToQuotedList, mapPropName } from './utils';
import type { ComponentInputProperty, OutputType } from './types';

/**
 * Creates a property declaration.
 *
 * @param prop A ComponentCompilerEvent or ComponentCompilerProperty to turn into a property declaration.
 * @param type The name of the type (e.g. 'string')
 * @param inlinePropertyAsSetter Inlines the entire property as an empty Setter, to aid Angulars Compilerp
 * @returns The property declaration as a string.
 */
function createPropertyDeclaration(
  prop: ComponentCompilerEvent | ComponentCompilerProperty,
  type: string,
  inlinePropertyAsSetter: boolean = false
): string {
  const comment = createDocComment(prop.docs);
  let eventName = prop.name;
  if (/[-/]/.test(prop.name)) {
    // If a member name includes a dash or a forward slash, we need to wrap it in quotes.
    // https://github.com/stenciljs/output-targets/issues/212
    eventName = `'${prop.name}'`;
  }

  if (inlinePropertyAsSetter) {
    return `${comment.length > 0 ? `  ${comment}` : ''}
  set ${eventName}(_: ${type}) {};`;
  } else {
    return `${comment.length > 0 ? `  ${comment}` : ''}
  ${eventName}: ${type};`;
  }
}

/**
 * Converts an event name into the property name used by the generated Angular wrapper by
 * collapsing `-` and `/` separators into camel case. Angular output metadata aliases that
 * property back to the DOM event name, so the event name itself is never changed.
 *
 * Event names that contain other characters, end in a separator, or start with a digit do not
 * yield a valid TypeScript identifier. Those are reported by `warnOnInvalidOutputPropertyNames`
 * rather than rewritten, because any rewrite would have to invent a name that consumers cannot
 * predict from the event name.
 *
 * `/` is used as a namespace separator for imperative events (e.g. Coveo Atomic's
 * `atomic/resolveResult`), which are dispatched and observed with `addEventListener` rather than
 * bound in a template — Angular's HTML lexer terminates an attribute name at `/`, so a binding can
 * never form. Collapsing the separator is still required for the generated wrapper to be valid
 * TypeScript. See https://github.com/stenciljs/output-targets/pull/482.
 */
const toOutputPropertyName = (eventName: string) =>
  eventName.replace(/[-/]+([a-zA-Z0-9_$])/g, (_, character) => character.toUpperCase());

/** Matches a property name that can be emitted as a bare class member. */
const VALID_IDENTIFIER_REGEX = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

/**
 * Warns about events whose names cannot be mapped to a valid TypeScript identifier. The wrapper
 * is still generated so the rest of the output is unaffected, but it will not compile until the
 * event is renamed, so the problem is surfaced at generation time instead of in the consumer's
 * build output.
 *
 * @param tagName The tag name of the Stencil component (e.g. 'my-component').
 * @param events The public events of the Stencil component.
 */
const warnOnInvalidOutputPropertyNames = (tagName: string, events: readonly ComponentCompilerEvent[]) => {
  for (const event of events) {
    const propertyName = toOutputPropertyName(event.name);

    if (VALID_IDENTIFIER_REGEX.test(propertyName)) {
      continue;
    }

    console.warn(
      `[Angular Output Target] The event "${event.name}" on <${tagName}> maps to the property ` +
        `"${propertyName}", which is not a valid TypeScript identifier, so the generated Angular ` +
        `wrapper will not compile. Rename the event via @Event({ eventName: '...' }) using ` +
        `letters, digits, "_" or "$", separated by "-". Names must not start with a digit.`
    );
  }
};

/**
 * The transform function to reference in generated code, exported from
 * `angular-component-lib/boolean-attribute`.
 */
export const INPUT_TRANSFORM_FUNCTION = 'nullableBooleanAttribute';

/**
 * Creates a formatted inputs text with required and transform declarations.
 *
 * Inputs are emitted as bare strings unless they carry options, in which case Angular's object
 * form is used (e.g. `{ name: 'myInput', required: true }`).
 *
 * @param inputs The inputs of the Stencil component (e.g. [{name: 'myInput', required: true]).
 * @returns The inputs list declaration as a string.
 */
function formatInputs(inputs: readonly ComponentInputProperty[]): string {
  return inputs
    .map((item) => {
      const options: string[] = [];

      if (item.required) {
        options.push('required: true');
      }

      if (item.transform) {
        options.push(`transform: ${INPUT_TRANSFORM_FUNCTION}`);
      }

      if (options.length === 0) {
        return `'${item.name}'`;
      }

      return `{ name: '${item.name}', ${options.join(', ')} }`;
    })
    .join(', ');
}

/**
 * What a wrapper needs to write its inputs as attributes during server rendering.
 */
export interface SsrInputs {
  /** Inputs whose attribute isn't the dash-cased prop name, mapped to that attribute. */
  attributes: Record<string, string>;
  /** Inputs whose every value goes through `ssrProp()`: no attribute, or not a primitive type. */
  refs: string[];
}

/**
 * Creates an Angular component declaration from formatted Stencil compiler metadata.
 *
 * @param tagName The tag name of the component.
 * @param inputs The inputs of the Stencil component (e.g. [{name: 'myInput', required: true]).
 * @param methods The methods of the Stencil component. (e.g. ['myMethod']).
 * @param includeImportCustomElements Whether to define the component as a custom element.
 * @param standalone Whether to define the component as a standalone component.
 * @param inlineComponentProps List of properties that should be inlined into the component definition.
 * @param events The events of the Stencil component for generating outputs.
 * @param ssr When set, the wrapper writes its inputs as attributes during server rendering.
 * `attributes` maps the inputs whose attribute isn't the dash-cased prop name to that attribute,
 * and `refs` lists the inputs whose every value goes through `ssrProp()`.
 * @returns The component declaration as a string.
 */
export const createAngularComponentDefinition = (
  tagName: string,
  inputs: readonly ComponentInputProperty[],
  methods: readonly string[],
  includeImportCustomElements = false,
  standalone = false,
  inlineComponentProps: readonly ComponentCompilerProperty[] = [],
  events: readonly ComponentCompilerEvent[] = [],
  ssr?: SsrInputs
) => {
  const tagNameAsPascal = dashToPascalCase(tagName);
  const publicEvents = events.filter((event) => !event.internal);

  warnOnInvalidOutputPropertyNames(tagName, publicEvents);

  const outputs = publicEvents.map((event) => {
    const propertyName = toOutputPropertyName(event.name);
    return propertyName === event.name ? propertyName : `${propertyName}: ${event.name}`;
  });

  const hasInputs = inputs.length > 0;
  const hasOutputs = outputs.length > 0;
  const hasMethods = methods.length > 0;

  // Formats the input strings into comma separated, single quoted values.
  const proxyCmpFormattedInputs = formatToQuotedList(inputs.map(mapPropName));
  // Formats the input strings into comma separated, single quoted values if optional.
  // Formats the required input strings into comma separated {name, required} objects.
  const formattedInputs = formatInputs(inputs);
  // Formats the output strings into comma separated, single quoted values.
  const formattedOutputs = formatToQuotedList(outputs);
  // Formats the method strings into comma separated, single quoted values.
  const formattedMethods = formatToQuotedList(methods);

  const proxyCmpOptions = [];

  if (includeImportCustomElements) {
    const defineCustomElementFn = `define${tagNameAsPascal}`;

    proxyCmpOptions.push(`\n  defineCustomElementFn: ${defineCustomElementFn}`);
  }

  if (hasInputs) {
    proxyCmpOptions.push(`\n  inputs: [${proxyCmpFormattedInputs}]`);
  }

  if (hasMethods) {
    proxyCmpOptions.push(`\n  methods: [${formattedMethods}]`);
  }

  if (ssr && hasInputs) {
    const ssrOptions = ['ssrProp'];
    const attributes = Object.entries(ssr.attributes).map(([prop, attr]) => `'${prop}': '${attr}'`);
    if (attributes.length) ssrOptions.push(`attributes: { ${attributes.join(', ')} }`);
    if (ssr.refs.length) ssrOptions.push(`refs: [${formatToQuotedList(ssr.refs)}]`);
    proxyCmpOptions.push(`\n  ssr: { ${ssrOptions.join(', ')} }`);
  }

  let standaloneOption = '';

  if (!standalone) {
    standaloneOption = `\n  standalone: false`;
  }

  const propertyDeclarations = inlineComponentProps.map((m) =>
    createPropertyDeclaration(m, `Components.${tagNameAsPascal}['${m.name}']`, true)
  );

  const outputDeclarations = publicEvents.map((event) => {
    const outputPropertyName = toOutputPropertyName(event.name);
    const outputType = `EventEmitter<${tagNameAsPascal}CustomEvent<${formatOutputType(tagNameAsPascal, event)}>>`;
    const outputAlias = outputPropertyName === event.name ? '' : `'${event.name}'`;
    return `@Output(${outputAlias}) ${outputPropertyName} = new ${outputType}();`;
  });

  const propertiesDeclarationText = [
    `protected el: HTML${tagNameAsPascal}Element;`,
    ...propertyDeclarations,
    ...outputDeclarations,
  ].join('\n  ');

  /**
   * Notes on the generated output:
   * - We disable @angular-eslint/no-inputs-metadata-property, so that
   * Angular does not complain about the inputs property. The output target
   * uses the inputs property to define the inputs of the component instead of
   * having to use the @Input decorator (and manually define the type and default value).
   * - Output bindings receive the native CustomEvent from the web component. The declared
   *   EventEmitter is for Angular metadata and typing; emitting from it would deliver events twice.
   */
  const output = `@ProxyCmp({${proxyCmpOptions.join(',')}\n})
@Component({
  selector: '${tagName}',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<ng-content></ng-content>',
  // eslint-disable-next-line @angular-eslint/no-inputs-metadata-property
  inputs: [${formattedInputs}],${hasOutputs ? `\n  outputs: [${formattedOutputs}],` : ''}${standaloneOption}
})
export class ${tagNameAsPascal} {
  ${propertiesDeclarationText}
  constructor(c: ChangeDetectorRef, r: ElementRef, protected z: NgZone) {
    c.detach();
    this.el = r.nativeElement;${ssr && hasInputs ? '\n    markServer(this);' : ''}
  }
}`;

  return output;
};

/**
 * Sanitizes and formats the component event type.
 * @param componentClassName The class name of the component (e.g. 'MyComponent')
 * @param event The Stencil component event.
 * @returns The sanitized event type as a string.
 */
const formatOutputType = (componentClassName: string, event: ComponentCompilerEvent) => {
  const prefix = `I${componentClassName}`;
  /**
   * The original attribute contains the original type defined by the devs.
   * This regexp normalizes the reference, by removing linebreaks,
   * replacing consecutive spaces with a single space, and adding a single space after commas.
   */
  return Object.entries(event.complexType.references)
    .filter(([_, refObject]) => refObject.location === 'local' || refObject.location === 'import')
    .reduce(
      (type, [src]) => {
        let renamedType = type;
        if (!type.startsWith(prefix)) {
          if (type.startsWith('{') && type.endsWith('}')) {
            /**
             * If the type starts with { and ends with }, it is an inline type.
             * For example, `{ a: string }`.
             * We don't need to rename these types, so we return the original type.
             */
            renamedType = type;
          } else {
            /**
             * If the type does not start with { and end with }, it is a reference type.
             * For example, `MyType`.
             * We need to rename these types, so we prepend the prefix.
             */
            renamedType = `I${componentClassName}${type}`;
          }
        }

        const prefixedTypeName = `${prefix}${src}`;
        return (
          renamedType
            .replace(new RegExp(`^${src}$`, 'g'), prefixedTypeName)
            // Capture all instances of the `src` field surrounded by non-word characters on each side and join them.
            .replace(new RegExp(`([^\\w])${src}([^\\w])`, 'g'), (_, p1, p2) => {
              /**
               * Replaces a complex type reference within a generic type.
               * For example, remapping a type like `EventEmitter<MyComponentCustomEvent<MyEvent<T>>>` to
               * `EventEmitter<MyComponentCustomEvent<IMyComponentMyEvent<IMyComponentT>>>`.
               */
              return [p1, prefixedTypeName, p2].join('');
            })
            // Capture all instances that contain sub types, e.g. `IMyComponent.SomeMoreComplexType.SubType`.
            .replace(new RegExp(`^${src}(\.\\w+)+$`, 'g'), (type: string) => {
              return `${prefix}${src}.${type.split('.').slice(1).join('.')}`;
            })
        );
      },
      event.complexType.original
        .replace(/\/\/.*$/gm, '') // Remove single-line comments before collapsing newlines
        .replace(/\n/g, ' ')
        .replace(/\s{2,}/g, ' ')
        .replace(/,\s*/g, ', ')
        .trim()
    );
};

/**
 * Creates a formatted comment block based on the JS doc comment.
 * @param doc The compiler jsdoc.
 * @returns The formatted comment block as a string.
 */
const createDocComment = (doc: CompilerJsDoc) => {
  if (doc.text.trim().length === 0 && doc.tags.length === 0) {
    return '';
  }
  return `/**
   * ${doc.text}${doc.tags.length > 0 ? ' ' : ''}${doc.tags.map((tag) => `@${tag.name} ${tag.text}`)}
   */`;
};

/**
 * Creates the component interface type definition.
 * @param outputType The output type.
 * @param tagNameAsPascal The tag name as PascalCase.
 * @param events The events to generate the interface properties for.
 * @param componentCorePackage The component core package.
 * @param customElementsDir The custom elements directory.
 * @param typesModule The module every component type is imported from (Stencil v5 only).
 * @returns The component interface type definition as a string.
 */
export const createComponentTypeDefinition = (
  outputType: OutputType,
  tagNameAsPascal: string,
  events: readonly ComponentCompilerEvent[],
  componentCorePackage: string,
  customElementsDir?: string,
  typesModule?: string
) => {
  const publicEvents = events.filter((ev) => !ev.internal);

  const eventTypeImports = createComponentEventTypeImports(tagNameAsPascal, publicEvents, {
    componentCorePackage,
    customElementsDir,
    outputType,
    typesModule,
  });
  const eventTypes = publicEvents.map((event) =>
    createPropertyDeclaration(
      { ...event, name: toOutputPropertyName(event.name) },
      `EventEmitter<${tagNameAsPascal}CustomEvent<${formatOutputType(tagNameAsPascal, event)}>>`
    )
  );
  const interfaceDeclaration = `export declare interface ${tagNameAsPascal} extends Components.${tagNameAsPascal} {`;

  const typeDefinition =
    (eventTypeImports.length > 0 ? `${eventTypeImports + '\n\n'}` : '') +
    `${interfaceDeclaration}${
      eventTypes.length === 0
        ? '}'
        : `
${eventTypes.join('\n')}
}`
    }`;

  return typeDefinition;
};
