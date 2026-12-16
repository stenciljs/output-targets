import { describe, it, expect } from 'vitest';

import { ComponentCompilerMeta, Config } from '@stencil/core/internal';
import {
  generateProxies,
  generateComponentProxy,
  generateBarrelFile,
  getPathToJSXTypes,
  isExported,
  usesExportMaps,
} from './output-vue';
import { PackageJSON, OutputTargetVue } from './types';

describe('generateProxies', () => {
  const components: ComponentCompilerMeta[] = [];
  const pkgData: PackageJSON = {
    types: 'dist/types/index.d.ts',
  };
  const rootDir: string = '';
  const config: Config = { outputTargets: [] };

  it('should include both polyfills and definCustomElements when both are true in the outputTarget', () => {
    const outputTarget: OutputTargetVue = {
      componentCorePackage: 'component-library',
      proxiesFile: '../component-library-vue/src/proxies.ts',
      includePolyfills: true,
      includeDefineCustomElements: true,
    };

    const finalText = generateProxies(config, components, pkgData, outputTarget, rootDir);
    expect(finalText).toEqual(
      `/* eslint-disable */
/* tslint:disable */
/* auto-generated vue proxies */
import { defineContainer, type StencilVueComponent } from '@stencil/vue-output-target/runtime';

import type { JSX } from 'component-library';

import { applyPolyfills, defineCustomElements } from 'component-library/dist/loader';


applyPolyfills().then(() => defineCustomElements());


`
    );
  });

  it('should include only defineCustomElements when includePolyfills is false in the outputTarget', () => {
    const outputTarget: OutputTargetVue = {
      componentCorePackage: 'component-library',
      proxiesFile: '../component-library-vue/src/proxies.ts',
      includePolyfills: false,
      includeDefineCustomElements: true,
    };

    const finalText = generateProxies(config, components, pkgData, outputTarget, rootDir);
    expect(finalText).toEqual(
      `/* eslint-disable */
/* tslint:disable */
/* auto-generated vue proxies */
import { defineContainer, type StencilVueComponent } from '@stencil/vue-output-target/runtime';

import type { JSX } from 'component-library';

import { defineCustomElements } from 'component-library/dist/loader';


defineCustomElements();


`
    );
  });

  it('should not include defineCustomElements or applyPolyfills if both are false in the outputTarget', () => {
    const outputTarget: OutputTargetVue = {
      componentCorePackage: 'component-library',
      proxiesFile: '../component-library-vue/src/proxies.ts',
      includePolyfills: false,
      includeDefineCustomElements: false,
    };

    const finalText = generateProxies(config, components, pkgData, outputTarget, rootDir);
    expect(finalText).toEqual(
      `/* eslint-disable */
/* tslint:disable */
/* auto-generated vue proxies */
import { defineContainer, type StencilVueComponent } from '@stencil/vue-output-target/runtime';

import type { JSX } from 'component-library';






`
    );
  });
  it('should include importCustomElements if true in the outputTarget', () => {
    const outputTarget: OutputTargetVue = {
      componentCorePackage: 'component-library',
      proxiesFile: '../component-library-vue/src/proxies.ts',
      includeImportCustomElements: true,
    };

    const finalText = generateProxies(config, components, pkgData, outputTarget, rootDir);
    expect(finalText).toEqual(
      `/* eslint-disable */
/* tslint:disable */
/* auto-generated vue proxies */
import { defineContainer, type StencilVueComponent } from '@stencil/vue-output-target/runtime';

import type { JSX } from 'component-library';






`
    );
  });
  it('should include importCustomElements with custom path if defined in outputTarget', () => {
    const outputTarget: OutputTargetVue = {
      componentCorePackage: 'component-library',
      proxiesFile: '../component-library-vue/src/proxies.ts',
      includeImportCustomElements: true,
      customElementsDir: 'custom-dir/hello',
    };

    const finalText = generateProxies(config, components, pkgData, outputTarget, rootDir);
    expect(finalText).toEqual(
      `/* eslint-disable */
/* tslint:disable */
/* auto-generated vue proxies */
import { defineContainer, type StencilVueComponent } from '@stencil/vue-output-target/runtime';

import type { JSX } from 'component-library/custom-dir/hello';






`
    );
  });
});

describe('generateProxies with transformTag', () => {
  const components: ComponentCompilerMeta[] = [];
  const pkgData: PackageJSON = { types: 'dist/types/index.d.ts' };
  const config: Config = { outputTargets: [] };
  const base: OutputTargetVue = {
    componentCorePackage: 'component-library',
    proxiesFile: '../component-library-vue/src/proxies.ts',
    includeDefineCustomElements: false,
    transformTag: true,
  };

  it('only imports transformTag without SSR, so getTagTransformer is not an unused import', () => {
    const finalText = generateProxies(config, components, pkgData, base, '');
    expect(finalText).toContain(`import { transformTag } from './tag-transformer.js';`);
    expect(finalText).not.toContain('getTagTransformer');
  });

  it('also imports getTagTransformer for the SSR wrappers', () => {
    const finalText = generateProxies(
      config,
      components,
      pkgData,
      { ...base, hydrateModule: 'component-library/hydrate' },
      ''
    );
    expect(finalText).toContain(`import { transformTag, getTagTransformer } from './tag-transformer.js';`);
  });
});

describe('generateComponentProxy', () => {
  const pkgData: PackageJSON = {
    types: 'dist/types/index.d.ts',
  };
  const rootDir: string = '';
  const config: Config = { outputTargets: [] };

  it('should generate a single component proxy file', () => {
    const component: ComponentCompilerMeta = {
      tagName: 'my-component',
      properties: [{ name: 'value', type: 'string', attribute: 'value' }],
      events: [{ name: 'myChange' }],
      methods: [],
    } as unknown as ComponentCompilerMeta;

    const outputTarget: OutputTargetVue = {
      componentCorePackage: 'component-library',
      proxiesFile: '../component-library-vue/src/proxies.ts',
      includeImportCustomElements: true,
      customElementsDir: 'components',
    };

    const result = generateComponentProxy(config, component, pkgData, outputTarget, rootDir);

    expect(result).toContain(
      "import { defineCustomElement as defineMyComponent } from 'component-library/components/my-component.js';"
    );
    expect(result).toContain("import type { JSX } from 'component-library/components';");
    expect(result).toContain('export const MyComponent');
  });
});

describe('generateBarrelFile', () => {
  it('should generate a barrel file that re-exports all components', () => {
    const components: ComponentCompilerMeta[] = [
      { tagName: 'my-button' },
      { tagName: 'my-input' },
    ] as unknown as ComponentCompilerMeta[];

    const result = generateBarrelFile(components);

    expect(result).toContain("export { MyButton } from './my-button.js';");
    expect(result).toContain("export { MyInput } from './my-input.js';");
    expect(result).toContain('This file was automatically generated by the Stencil Vue Output Target.');
  });
});

describe('usesExportMaps', () => {
  it('is true for a Stencil v5 project with generateExportMaps', () => {
    const config = { generateExportMaps: true, outputTargets: [{ type: 'standalone' }] } as unknown as Config;
    expect(usesExportMaps(config)).toBe(true);
  });

  it('is false for a Stencil v4 project, whose exports map lacks the entries the proxies need', () => {
    const config = { generateExportMaps: true, outputTargets: [{ type: 'dist-custom-elements' }] } as unknown as Config;
    expect(usesExportMaps(config)).toBe(false);
  });

  it('is false when generateExportMaps is not set', () => {
    const config = { outputTargets: [{ type: 'standalone' }] } as unknown as Config;
    expect(usesExportMaps(config)).toBe(false);
  });
});

describe('getPathToJSXTypes in Stencil v5', () => {
  it('imports types from <pkg>/components with an exports map, whichever output the proxies use', () => {
    const config = {
      generateExportMaps: true,
      outputTargets: [{ type: 'standalone' }, { type: 'types', dir: 'build/typings' }],
    } as unknown as Config;

    expect(
      getPathToJSXTypes(config, { componentCorePackage: 'my-lib', includeImportCustomElements: true } as any)
    ).toBe('my-lib/components');
    expect(getPathToJSXTypes(config, { componentCorePackage: 'my-lib' } as any)).toBe('my-lib/components');
  });

  it('imports types from the types dir without an exports map, following a custom dir', () => {
    const config = {
      rootDir: '/project',
      outputTargets: [{ type: 'standalone' }, { type: 'types', dir: '/project/build/typings' }],
    } as unknown as Config;

    expect(
      getPathToJSXTypes(config, { componentCorePackage: 'my-lib', includeImportCustomElements: true } as any)
    ).toBe('my-lib/build/typings/components');
  });

  describe('with a hand-written exports map', () => {
    const config = {
      rootDir: '/project',
      outputTargets: [{ type: 'loader-bundle' }, { type: 'types', dir: '/project/dist/types' }],
    } as unknown as Config;
    const outputTarget = { componentCorePackage: 'my-lib' } as OutputTargetVue;
    const pkg = (exports: unknown) => ({ name: 'my-lib', types: 'dist/types/index.d.ts', exports }) as PackageJSON;

    it('falls back to the package root when the types dir is not exported', () => {
      expect(getPathToJSXTypes(config, outputTarget, pkg({ '.': './dist/index.js' }))).toBe('my-lib');
    });

    it('keeps the types dir when it is exported', () => {
      expect(getPathToJSXTypes(config, outputTarget, pkg({ '.': './x.js', './dist/*': './dist/*' }))).toBe(
        'my-lib/dist/types/components'
      );
    });

    it('keeps the types dir without an exports map', () => {
      expect(getPathToJSXTypes(config, outputTarget, pkg(undefined))).toBe('my-lib/dist/types/components');
    });

    it("ignores another package's exports map", () => {
      const other = { ...pkg({ '.': './x.js' }), name: 'my-lib-vue' };
      expect(getPathToJSXTypes(config, outputTarget, other)).toBe('my-lib/dist/types/components');
    });

    it('uses the resolved path in the generated proxies', () => {
      const text = generateProxies(
        config,
        [],
        pkg({ '.': './dist/index.js' }),
        { ...outputTarget, proxiesFile: '../vue/src/proxies.ts' } as OutputTargetVue,
        '/project'
      );
      expect(text).toContain("import type { JSX } from 'my-lib';");
    });
  });
});

describe('isExported', () => {
  it('allows everything without a map', () => {
    expect(isExported(undefined, 'dist/types/components')).toBe(true);
  });

  it('matches exact keys and patterns', () => {
    expect(isExported({ './dist/types/components': './a.d.ts' }, 'dist/types/components')).toBe(true);
    expect(isExported({ './dist/*': './dist/*' }, 'dist/types/components')).toBe(true);
    expect(isExported({ './dist/*.js': './dist/*.js' }, 'dist/types/components')).toBe(false);
  });

  it('blocks paths the map leaves out, targets set to null, and root-only maps', () => {
    expect(isExported({ '.': './index.js', './loader': './loader.js' }, 'dist/types/components')).toBe(false);
    expect(isExported({ './dist/*': './dist/*', './dist/types/*': null }, 'dist/types/components')).toBe(false);
    expect(isExported({ import: './index.js', types: './index.d.ts' }, 'dist/types/components')).toBe(false);
    expect(isExported('./index.js', 'dist/types/components')).toBe(false);
  });
});
