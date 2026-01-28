import { expect } from 'chai';
import { formatCurrency, capitalize } from './format.utils';

describe('Format Utils', () => {
  describe('formatCurrency', () => {
    it('should format numbers as USD currency', () => {
      expect(formatCurrency(1000)).to.equal('$1,000.00');
      expect(formatCurrency(10.5)).to.equal('$10.50');
    });
  });

  describe('capitalize', () => {
    it('should capitalize the first letter of a string', () => {
      expect(capitalize('hello')).to.equal('Hello');
      expect(capitalize('world')).to.equal('World');
    });

    it('should return an empty string if input is empty', () => {
      expect(capitalize('')).to.equal('');
    });
  });
});
