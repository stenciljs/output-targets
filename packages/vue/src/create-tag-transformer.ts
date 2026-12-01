const header = `/* eslint-disable */
/* tslint:disable */
`;

/**
 * Use the component library's own `transformTag`, so the wrappers always agree with the runtime
 * that registers the components - however (and by whom) the transformer was set. `setTagTransformer`
 * is wrapped to keep a copy of the app's transformer for the SSR wrappers: returning the runtime's
 * `transformTag` from `getTagTransformer` would hand the hydrate module a transformer even when the
 * app never set one (and one that calls itself when both share a runtime).
 */
const delegateTo = (
  module: string
) => `${header}import { setTagTransformer as runtimeSetTagTransformer } from '${module}';

export { transformTag } from '${module}';

let tagTransformer: ((tagName: string) => string) | undefined;

export const setTagTransformer = (transformer: (tagName: string) => string) => {
  runtimeSetTagTransformer(transformer);
  tagTransformer = transformer;
};

export const getTagTransformer = () => tagTransformer;
`;

export const createTagTransformer = ({
  stencilPackageName,
  customElementsDir,
  exportMaps,
  lazy,
  loaderModule,
  isV5,
}: {
  stencilPackageName: string;
  customElementsDir: string;
  /** Import through the package's `exports` map (`<pkg>/standalone`) instead of a deep path. */
  exportMaps?: boolean;
  /** The wrappers register components through the lazy loader (`includeDefineCustomElements`). */
  lazy?: boolean;
  /** Where the proxies import the lazy loader from - see `getPathToCorePackageLoader()`. */
  loaderModule?: string;
  /** Stencil v5 exports `setTagTransformer` and `transformTag` from both the loader and standalone entries. */
  isV5?: boolean;
}) => {
  const standaloneModule = exportMaps
    ? `${stencilPackageName}/standalone`
    : `${stencilPackageName}/${customElementsDir}/index.js`;

  if (isV5) {
    return delegateTo(lazy && loaderModule ? loaderModule : standaloneModule);
  }

  // v4 (standalone or lazy): its standalone entry only exports `setTagTransformer`, so keep a copy
  // to read back. v4's loader doesn't export the transformer at all, and the library root isn't
  // guaranteed to export `setTagTransformer`, so the lazy loader keeps this behaviour too.
  return `${header}import { setTagTransformer as clientSetTagTransformer } from '${standaloneModule}';

let tagTransformer: ((tagName: string) => string) | undefined;

export const setTagTransformer = (transformer: (tagName: string) => string) => {
  clientSetTagTransformer(transformer);
  tagTransformer = transformer;
};

export const transformTag = (tag: string): string => {
  return tagTransformer ? tagTransformer(tag) : tag;
};

export const getTagTransformer = () => tagTransformer;
`;
};
