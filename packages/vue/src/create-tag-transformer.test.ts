import { describe, it, expect } from 'vitest';

import { createTagTransformer } from './create-tag-transformer';

const base = { stencilPackageName: 'my-lib', customElementsDir: 'components' };

describe('createTagTransformer', () => {
  describe('Stencil v4', () => {
    it('wraps the standalone build, keeping a copy of the transformer', () => {
      const out = createTagTransformer(base);
      expect(out).toContain(
        `import { setTagTransformer as clientSetTagTransformer } from 'my-lib/components/index.js';`
      );
      expect(out).toContain('let tagTransformer');
    });

    it('keeps the standalone wrapper for the lazy loader, as v4 roots may not export setTagTransformer', () => {
      const out = createTagTransformer({ ...base, lazy: true, loaderModule: 'my-lib/dist/loader' });
      expect(out).toContain(
        `import { setTagTransformer as clientSetTagTransformer } from 'my-lib/components/index.js';`
      );
      expect(out).not.toContain(`from 'my-lib';`);
      expect(out).not.toContain('my-lib/dist/loader');
    });
  });

  describe('Stencil v5', () => {
    it('re-exports from the loader for the lazy loader', () => {
      const out = createTagTransformer({ ...base, isV5: true, lazy: true, loaderModule: 'my-lib/loader' });
      expect(out).toContain(`import { setTagTransformer as runtimeSetTagTransformer } from 'my-lib/loader';`);
      expect(out).toContain(`export { transformTag } from 'my-lib/loader';`);
    });

    it('re-exports from the standalone export map entry', () => {
      const out = createTagTransformer({ ...base, isV5: true, exportMaps: true });
      expect(out).toContain(`export { transformTag } from 'my-lib/standalone';`);
    });

    it('re-exports from the standalone index without export maps', () => {
      const out = createTagTransformer({ ...base, isV5: true });
      expect(out).toContain(`export { transformTag } from 'my-lib/components/index.js';`);
    });

    it('only hands SSR the transformer the app set, not the runtime transformTag', () => {
      const out = createTagTransformer({ ...base, isV5: true });
      expect(out).toContain('export const getTagTransformer = () => tagTransformer;');
      expect(out).not.toContain('() => transformTag');
    });
  });
});
