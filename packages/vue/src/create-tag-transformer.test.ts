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

    it('re-exports from the library root for the lazy loader', () => {
      const out = createTagTransformer({ ...base, lazy: true, loaderModule: 'my-lib/dist/loader' });
      expect(out).toContain(`export { setTagTransformer, transformTag } from 'my-lib';`);
      expect(out).toContain('export const getTagTransformer = () => transformTag;');
      expect(out).not.toContain('my-lib/dist/loader');
      expect(out).not.toContain('let tagTransformer');
    });
  });

  describe('Stencil v5', () => {
    it('re-exports from the loader for the lazy loader', () => {
      const out = createTagTransformer({ ...base, isV5: true, lazy: true, loaderModule: 'my-lib/loader' });
      expect(out).toContain(`export { setTagTransformer, transformTag } from 'my-lib/loader';`);
      expect(out).not.toContain('let tagTransformer');
    });

    it('re-exports from the standalone export map entry', () => {
      const out = createTagTransformer({ ...base, isV5: true, exportMaps: true });
      expect(out).toContain(`export { setTagTransformer, transformTag } from 'my-lib/standalone';`);
      expect(out).not.toContain('let tagTransformer');
    });

    it('re-exports from the standalone index without export maps', () => {
      const out = createTagTransformer({ ...base, isV5: true });
      expect(out).toContain(`export { setTagTransformer, transformTag } from 'my-lib/components/index.js';`);
    });
  });
});
