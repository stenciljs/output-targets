import type { Config } from '@stencil/core';
import type { OutputTargetDistCustomElements } from '@stencil/core/internal';
import { isAbsolute, relative } from 'node:path';
import { createComponentWrappers } from './create-component-wrappers.js';
import type { RenderToStringOptions } from './runtime/ssr.js';

export interface ReactOutputTargetOptions {
  /**
   * Specify the output directory or path where the generated React components will be saved.
   */
  outDir: string;
  /**
   * Specify the components that should be excluded from the React output target.
   */
  excludeComponents?: string[];
  /**
   * The package name of the Stencil project.
   *
   * This value is automatically detected from the package.json file of the Stencil project.
   * If the validation fails, you can manually assign the package name.
   */
  stencilPackageName?: string;
  /**
   * The directory where the custom elements are saved.
   *
   * This value is automatically detected from the Stencil configuration file for the dist-custom-elements output target.
   * If you are working in an environment that uses absolute paths, consider setting this value manually.
   */
  customElementsDir?: string;
  /**
   * To enable server side rendering, provide the path to the hydrate module, e.g. `my-component/hydrate`.
   * By default this value is undefined and server side rendering is disabled.
   */
  hydrateModule?: string;
  /**
   * The name of the package that exports all React wrapped Stencil components for client side rendering.
   * This options is required when `hydrateModule` is set for server side rendering to work.
   */
  clientModule?: string;
  /**
   * Specify the components that should be excluded from server side rendering.
   */
  excludeServerSideRenderingFor?: string[];
  /**
   * If `true`, the output target will generate a separate ES module for each React component wrapper (better for tree-shaking).
   * @default false
   */
  esModules?: boolean;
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
  serializeShadowRoot?: RenderToStringOptions['serializeShadowRoot'];
  /**
   * Use `transformTag` to enable runtime tag name transformation for your components.
   * When enabled, the output target will import `transformTag` from your component library
   * and apply it when rendering components.
   *
   * You must export `transformTag` from the root entry of your component library:
   * ```ts
   * // src/index.ts
   * export { transformTag } from '@stencil/core';
   * ```
   *
   * @default false
   */
  transformTag?: boolean;
}

const PLUGIN_NAME = 'react-output-target';

const DIST_CUSTOM_ELEMENTS_DEFAULT_DIR = 'dist/components';
const DIST_CUSTOM_ELEMENTS = 'dist-custom-elements';
const STANDALONE = 'standalone';
const HYDRATE_OUTPUT_TARGET = 'dist-hydrate-script';
const SSR_OUTPUT_TARGET = 'ssr';
// Stencil v5 removed the `@stencil/core/internal` entry point, so anything that ends up in
// our public typings is derived from the root `Config` type, which v4 and v5 both export.
type OutputTargetCustom = Extract<NonNullable<Config['outputTargets']>[number], { type: 'custom' }>;
type BuildCtx = Parameters<OutputTargetCustom['generator']>[2];

const TYPES_OUTPUT_TARGET = 'types';
const TYPES_DEFAULT_DIR = 'dist/types';

/**
 * Turn an output directory into the form used inside an import specifier: relative to the
 * project root, with forward slashes. `path.relative()` returns backslashes on Windows, which
 * would otherwise end up in the generated imports.
 */
const toImportPath = (rootDir: string, dir: string): string =>
  (isAbsolute(dir) ? relative(rootDir, dir) : dir).replace(/\\/g, '/');

interface ReactOutputTarget extends OutputTargetCustom {
  __internal_getCustomElementsDir: () => string;
}

/**
 * Creates an output target for binding Stencil components to be used in a React context
 * @public
 * @param outputTarget the user-defined output target defined in a Stencil configuration file
 * @returns an output target that can be used by the Stencil compiler
 */
export const reactOutputTarget = ({
  outDir,
  esModules,
  stencilPackageName,
  excludeComponents,
  customElementsDir: customElementsDirOverride,
  hydrateModule,
  clientModule,
  excludeServerSideRenderingFor,
  serializeShadowRoot,
  transformTag,
}: ReactOutputTargetOptions): ReactOutputTarget => {
  let customElementsDir = DIST_CUSTOM_ELEMENTS_DEFAULT_DIR;
  let componentsTypesDir = DIST_CUSTOM_ELEMENTS_DEFAULT_DIR;
  let exportMaps = false;
  let typesFromComponentsFile = false;
  let ssrEndMarker = false;
  return {
    type: 'custom',
    name: PLUGIN_NAME,
    validate(config) {
      const isV5 = (config.outputTargets || []).some((o: any) =>
        ['loader-bundle', 'standalone', 'ssr', 'types'].includes(o.type)
      );

      /**
       * When the Stencil project generates a package.json `exports` map, deep `dist/` imports
       * are blocked for consumers, so the wrappers import through the map's entries instead.
       * Stencil v5 only: v4's map has no `./components`, `./standalone` or `./ssr` entry.
       */
      exportMaps = isV5 && (config as { generateExportMaps?: boolean }).generateExportMaps === true;

      /**
       * In Stencil v5 every component type lives in the `types` output's `components.d.ts`, so
       * event types are imported from there too. v4 keeps importing them from the package root.
       */
      typesFromComponentsFile = isV5;

      /**
       * Stencil v5 holds a streamed SSR host until an end marker arrives, which the SSR wrappers
       * lose; the client components add it back once React has hydrated the host.
       */
      ssrEndMarker = isV5;

      /**
       * Validate the configuration to ensure that the dist-custom-elements
       * output target is defined in the Stencil configuration.
       *
       * This context is used to detect a customized output path.
       */
      if (customElementsDirOverride) {
        customElementsDir = customElementsDirOverride;
        componentsTypesDir = customElementsDirOverride;
      } else {
        const customElementsOutputTarget = (config.outputTargets || []).find(
          (o: any) => o.type === DIST_CUSTOM_ELEMENTS || o.type === STANDALONE
        ) as OutputTargetDistCustomElements;
        if (customElementsOutputTarget == null) {
          const isV5 = (config.outputTargets || []).some((o: any) =>
            ['loader-bundle', 'standalone', 'ssr', 'types'].includes(o.type)
          );
          const requiredTarget = isV5 ? STANDALONE : DIST_CUSTOM_ELEMENTS;
          throw new Error(
            `The '${PLUGIN_NAME}' requires '${requiredTarget}' output target. Add { type: '${requiredTarget}' }, to the outputTargets config.`
          );
        }
        if ((customElementsOutputTarget as any).type === STANDALONE) {
          /**
           * In Stencil v5, `Components` types are emitted by the `types` output target
           * (not by `standalone`). Resolve the types dir independently of the JS output dir.
           */
          const typesTarget = (config.outputTargets || []).find((o: any) => o.type === TYPES_OUTPUT_TARGET) as any;
          const rawTypesDir = typesTarget?.dir ?? TYPES_DEFAULT_DIR;
          const typesDir = toImportPath(config.rootDir!, rawTypesDir);
          componentsTypesDir = `${typesDir}/components`;
          // customElementsDir stays as default (dist/components) unless standalone.dir is set
          if ((customElementsOutputTarget as any).dir !== undefined) {
            const dir = (customElementsOutputTarget as any).dir;
            customElementsDir = toImportPath(config.rootDir!, dir);
          }
        } else if (customElementsOutputTarget.dir !== undefined) {
          /**
           * If the developer has configured a custom output path for the Stencil components,
           * we need to use that path when importing the components in the React components.
           * In Stencil v4 the dir is normalised to an absolute path before validate runs,
           * so convert it back to a rootDir-relative path for use in import specifiers.
           */
          const dir = customElementsOutputTarget.dir;
          customElementsDir = toImportPath(config.rootDir!, dir);
          componentsTypesDir = customElementsDir;
        }

        /**
         * For the legacy `dist-custom-elements` output target, validate that externalRuntime is
         * disabled so the Stencil runtime includes hydration flags.
         */
        if (
          customElementsOutputTarget.type === DIST_CUSTOM_ELEMENTS &&
          customElementsOutputTarget.externalRuntime !== false
        ) {
          throw new Error(
            `The '${PLUGIN_NAME}' requires the '${DIST_CUSTOM_ELEMENTS}' output target to have 'externalRuntime: false' set in its configuration.`
          );
        }
      }

      /**
       * Validate the configuration to ensure that the dist-hydrate-script
       * output target is defined in the Stencil configuration if the hydrateModule is provided.
       */
      if (hydrateModule) {
        const hydrateOutputTarget = (config.outputTargets || []).find(
          (o: any) => o.type === HYDRATE_OUTPUT_TARGET || o.type === SSR_OUTPUT_TARGET
        );
        if (hydrateOutputTarget == null) {
          const isV5 = (config.outputTargets || []).some((o: any) =>
            ['loader-bundle', 'standalone', 'ssr', 'types'].includes(o.type)
          );
          const requiredTarget = isV5 ? SSR_OUTPUT_TARGET : HYDRATE_OUTPUT_TARGET;
          throw new Error(
            `The '${PLUGIN_NAME}' requires '${requiredTarget}' output target when the 'hydrateModule' option is set. Add { type: '${requiredTarget}' }, to the outputTargets config.`
          );
        }

        if (clientModule == null) {
          throw new Error(
            `The '${PLUGIN_NAME}' requires the 'clientModule' option when the 'hydrateModule' option is set. Please provide the clientModule manually to the ${PLUGIN_NAME} output target.`
          );
        }
      }

      /**
       * Validate the configuration to detect the package name of the Stencil project.
       */
      if (stencilPackageName === undefined) {
        if (config.sys && config.packageJsonFilePath) {
          const { name: packageName } = JSON.parse(config.sys.readFileSync(config.packageJsonFilePath, 'utf8'));
          stencilPackageName = packageName;
        }

        if (!stencilPackageName) {
          throw new Error(
            `Unable to find the package name in the package.json file: ${config.packageJsonFilePath}. Please provide the stencilPackageName manually to the ${PLUGIN_NAME} output target.`
          );
        }
      }
    },
    async generator(_config, compilerCtx, buildCtx: BuildCtx) {
      const timespan = buildCtx.createTimeSpan(`generate ${PLUGIN_NAME} started`, true);

      const components = buildCtx.components;

      const sourceFiles = createComponentWrappers({
        outDir,
        components,
        stencilPackageName: stencilPackageName!,
        customElementsDir,
        componentsTypesDir,
        excludeComponents,
        esModules: esModules === true,
        hydrateModule,
        clientModule,
        excludeServerSideRenderingFor,
        serializeShadowRoot,
        transformTag,
        exportMaps,
        typesFromComponentsFile,
        ssrEndMarker,
      });

      await Promise.all(
        Object.entries(sourceFiles).map(([filePath, sourceFile]) => compilerCtx.fs.writeFile(filePath, sourceFile))
      );

      timespan.finish(`generate ${PLUGIN_NAME} finished`);
    },
    __internal_getCustomElementsDir() {
      return customElementsDir;
    },
  };
};
