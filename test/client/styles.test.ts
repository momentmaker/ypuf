import { describe, expect, it } from 'vitest';

const components = import.meta.glob<string>('../../src/client/**/*.tsx', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const stylesheets = import.meta.glob<string>('../../src/client/{pages,demo,ui,box}/*.css', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const PRINT = /@media print\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g;
const CLASS_NAMES = /className=(?:"([^"]*)"|\{([^}]*)\})/g;

/** The classes a stylesheet styles wherever they are, such as `.year` but not `.sheet .year`. */
function reachOf(css: string): string[] {
  const rules = css.replace(/\/\*.*?\*\//gs, '').replace(PRINT, '');
  const selectors = [...rules.matchAll(/([^{}]+)\{/g)].flatMap(([, list = '']) => list.split(','));
  return selectors.flatMap((one) => /^\s*\.([\w-]+)(?::[\w-]+(?:\([^)]*\))?)*\s*$/.exec(one)?.[1] ?? []);
}

const classesIn = (component: string) =>
  new Set(
    [...component.matchAll(CLASS_NAMES)].flatMap(([, plain, code]) => (plain ?? code ?? '').split(/[^\w-]+/)),
  );

describe('every page’s stylesheet is global', () => {
  it.each(Object.entries(stylesheets))('so %s only styles what imports it', (path, css) => {
    const file = path.split('/').at(-1);
    const others = Object.entries(components).filter(([, code]) => !code.includes(`/${file}';`));
    const reached = reachOf(css).flatMap((name) =>
      others.filter(([, code]) => classesIn(code).has(name)).map(([other]) => `.${name} in ${other}`),
    );
    expect(reached).toEqual([]);
  });
});

describe('the houses on the street', () => {
  it('keep their order among themselves, so none lies over the buttons below', () => {
    // #given
    const [street = ''] = Object.values(
      import.meta.glob<string>('../../src/client/street/street.css', {
        query: '?raw',
        import: 'default',
        eager: true,
      }),
    );

    // #when
    const rule = /^\.street \{([^}]*)\}/m.exec(street)?.[1];

    // #then
    expect(rule).toContain('isolation: isolate;');
  });
});
