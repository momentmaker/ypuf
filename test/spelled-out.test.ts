import { describe, expect, it } from 'vitest';
import { dollarsInWords } from '../src/shared/spelled-out.ts';

describe('an amount in words', () => {
  it.each([
    ['two thousand ninety-five dollars', 2095],
    ['One Thousand Eight Hundred Fifty and 00/100 Dollars', 1850],
    ['Twenty-One Hundred Dollars', 2100],
    ['one thousand seven hundred and twelve dollars only', 1712],
    ['Nine Hundred and no/100 dollars', 900],
    ['Eight hundred dollars and no cents', 800],
    ['EIGHTEEN HUNDRED FIFTY DOLLARS per month', 1850],
  ])('is a number: %s', (written, expected) => {
    expect(dollarsInWords(written)).toBe(expected);
  });

  it.each([
    'mil quinientos dólares',
    'fair market rent',
    '',
    'one hundred and 50/100 dollars',
    'nine hundred dollars and fifty cents',
    '$1,850.00',
  ])('is nothing to go by when it’s “%s”', (written) => {
    expect(dollarsInWords(written)).toBeNull();
  });
});
