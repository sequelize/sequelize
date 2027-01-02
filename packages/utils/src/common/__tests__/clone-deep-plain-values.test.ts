import { cloneDeepPlainValues } from '@sequelize/utils';
import { expect } from 'chai';

describe('cloneDeepPlainValues', () => {
  it('should clone plain values', () => {
    const value = { a: 1, b: 2 };
    const clonedValue = cloneDeepPlainValues(value);
    expect(clonedValue).to.deep.equal(value);
    expect(clonedValue).not.to.equal(value);
  });

  it('should clone arrays', () => {
    const value = [1, 2, 3];
    const clonedValue = cloneDeepPlainValues(value);
    expect(clonedValue).to.deep.equal(value);
    expect(clonedValue).not.to.equal(value);
  });

  it('keeps the holes of sparse arrays', () => {
    const value: number[] = [];
    value[2] = 7;
    value.length = 4;

    const clone = cloneDeepPlainValues(value);

    expect(Object.keys(clone)).to.deep.equal(['2']);
    expect(clone.length).to.equal(4);
  });

  it('should clone nested structures', () => {
    const value = { a: { b: { c: 1 } } };
    const clonedValue = cloneDeepPlainValues(value);
    expect(clonedValue).to.deep.equal(value);
    expect(clonedValue).not.to.equal(value);
  });

  it('should transfer unclonable values when flag is set', () => {
    const value = { a: new Map() };
    const clonedValue = cloneDeepPlainValues(value, true);
    expect(clonedValue).to.deep.equal(value);
    expect(clonedValue).not.to.equal(value);
    expect(clonedValue.a).to.equal(value.a);
  });

  it('should throw an error when encountering unclonable values and the transfer flag is not set', () => {
    const value = { a: new Map() };
    expect(() => cloneDeepPlainValues(value)).to.throw();
  });

  it('reproduces circular references in the clone', () => {
    const node: { children: unknown[]; root?: unknown } = { children: [] };
    node.root = node;
    node.children.push({ parent: node }, node.children);

    const clone: any = cloneDeepPlainValues(node);

    expect(clone).not.to.equal(node);
    expect(clone.root).to.equal(clone);
    expect(clone.children).not.to.equal(node.children);
    expect(clone.children[0].parent).to.equal(clone);
    expect(clone.children[1]).to.equal(clone.children);
  });

  it('clones a value that is referenced more than once only once', () => {
    const shared = { c: 1 };
    const clone = cloneDeepPlainValues({ a: shared, b: [shared] });

    expect(clone.a).not.to.equal(shared);
    expect(clone.b[0]).to.equal(clone.a);
  });
});
