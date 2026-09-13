import { parse, validate, buildSchema } from 'graphql';
import { depthLimitRule, nodeLimitRule } from './query-guards';

/**
 * The guards run as graphql-js validation rules, so we test them the way the
 * server uses them: parse a document, run `validate` with the rule against a
 * schema, and assert on the returned errors.
 */
const schema = buildSchema(`
  type Node { id: ID!, child: Node, children: [Node!]! }
  type Query { root: Node, a: Node, ping: String }
`);

function errorsFor(query: string, rules: ReturnType<typeof depthLimitRule>[]) {
  return validate(schema, parse(query), rules);
}

describe('GraphQL query guards', () => {
  it('nodeLimitRule allows a small query', () => {
    const errs = errorsFor(`{ ping a { id } }`, [nodeLimitRule(50)]);
    expect(errs).toHaveLength(0);
  });

  it('nodeLimitRule rejects alias amplification over the cap', () => {
    const aliases = Array.from({ length: 60 }, (_, i) => `x${i}: ping`).join(
      ' ',
    );
    const errs = errorsFor(`{ ${aliases} }`, [nodeLimitRule(50)]);
    expect(errs.length).toBeGreaterThan(0);
    expect(errs[0].message).toMatch(/too many fields/i);
  });

  it('depthLimitRule allows a shallow query', () => {
    const errs = errorsFor(`{ root { child { id } } }`, [depthLimitRule(5)]);
    expect(errs).toHaveLength(0);
  });

  it('depthLimitRule rejects an over-deep query', () => {
    // root>child>child>child>child>child = depth 6, limit 4
    const errs = errorsFor(
      `{ root { child { child { child { child { child { id } } } } } } }`,
      [depthLimitRule(4)],
    );
    expect(errs.length).toBeGreaterThan(0);
    expect(errs[0].message).toMatch(/too deeply nested/i);
  });

  it('both rules together leave a normal query untouched', () => {
    const errs = errorsFor(`{ root { id child { id } } a { id } }`, [
      depthLimitRule(15),
      nodeLimitRule(1500),
    ]);
    expect(errs).toHaveLength(0);
  });
});
