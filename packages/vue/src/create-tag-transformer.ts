const header = `/* eslint-disable */
/* tslint:disable */
`;

/**
 * Re-export the component library's own transformer, so the wrappers always agree with the
 * runtime that registers the components - however (and by whom) the transformer was set.
 */
const delegateTo = (module: string) => `${header}import { transformTag } from '${module}';

export { setTagTransformer, transformTag } from '${module}';

export const getTagTransformer = () => transformTag;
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
  /** The wrappers are used with the lazy loader (`includeImportCustomElements` isn't set). */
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

  // v4's loader doesn't export the transformer, so the library must re-export
  // `setTagTransformer` / `transformTag` from `@stencil/core` in its root entry
  if (lazy) {
    return delegateTo(stencilPackageName);
  }

  // v4's standalone entry only exports `setTagTransformer`, so keep a copy to read back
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
