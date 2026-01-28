import { expect } from 'chai';

describe('Sample Test Suite', () => {
  it('should pass a simple assertion', () => {
    expect(1 + 1).to.equal(2);
  });

  it('should handle strings correctly', () => {
    const greeting = 'Hello, CRMS!';
    expect(greeting).to.be.a('string');
    expect(greeting).to.include('CRMS');
  });
});
