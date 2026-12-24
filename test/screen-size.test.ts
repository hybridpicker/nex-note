import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_PAGE_SETUP } from '../src/layout/page-setup.ts';
import { pixelsPerUnit } from '../src/layout/screen-size.ts';

test('at 100 % a staff has the height of the print, on paper of any staff size', () => {
  const staff = (staffSize: number, zoom: number, inch: number) => Math.round(pixelsPerUnit({ ...DEFAULT_PAGE_SETUP, staffSize }, zoom, inch) * 40 * 10) / 10;
  assert.equal(staff(7, 100, 96), 26.5);
  assert.equal(staff(5, 100, 96), 18.9);
  assert.equal(staff(7, 200, 96), 52.9);
  assert.equal(staff(7, 100, 132), 36.4, 'an iPad has more pixels to the inch');
});
