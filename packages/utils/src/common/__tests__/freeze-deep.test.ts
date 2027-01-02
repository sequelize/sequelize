import { freezeDeep, freezeDescendants } from '@sequelize/utils';
import { expect } from 'chai';

describe('freezeDeep', () => {
  it('should freeze a plain object', () => {
    const obj = { a: 1, b: 2 };
    const result = freezeDeep(obj);
    expect(Object.isFrozen(result)).to.equal(true);
  });

  it('should freeze nested objects', () => {
    const obj = { a: 1, b: { c: 3 } };
    const result = freezeDeep(obj);
    expect(Object.isFrozen(result.b)).to.equal(true);
  });

  it('should not freeze non-plain objects', () => {
    const obj = { a: 1, b: new Date() };
    const result = freezeDeep(obj);
    expect(Object.isFrozen(result.b)).to.equal(false);
  });

  it('freezes every object of a cycle', () => {
    const a: { b?: object } = {};
    const b = { list: [a] };
    a.b = b;

    freezeDeep(a);

    expect([a, b, b.list].every(value => Object.isFrozen(value))).to.equal(true);
  });

  it('visits a value that is referenced more than once only once', () => {
    let reads = 0;
    const shared = {
      get value() {
        reads++;

        return 1;
      },
    };

    freezeDeep({ a: shared, b: [shared, shared] });

    expect(reads).to.equal(1);
    expect(Object.isFrozen(shared)).to.equal(true);
  });
});

describe('freezeDescendants', () => {
  it('should freeze descendants of an object', () => {
    const obj = { a: 1, b: { c: 3 } };
    const result = freezeDescendants(obj);
    expect(Object.isFrozen(result)).to.equal(false);
    expect(Object.isFrozen(result.b)).to.equal(true);
  });

  it('should not freeze non-plain object descendants', () => {
    const obj = { a: new Date() };
    const result = freezeDescendants(obj);
    expect(Object.isFrozen(result.a)).to.equal(false);
  });

  it('does not freeze the object itself if a descendant references it', () => {
    const parent: { child?: { parent: object } } = {};
    const child = { parent };
    parent.child = child;

    freezeDescendants(parent);

    expect(Object.isFrozen(child)).to.equal(true);
    expect(Object.isFrozen(parent)).to.equal(false);
  });
});
