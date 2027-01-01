import { describe, expect, it } from 'vitest';
import { type Device, invitationFor } from '../../src/client/invitation.ts';

/** A phone on which somebody just took their first receipt, in the browser. */
const PHONE: Device = {
  isPhone: true,
  isInstalled: false,
  howToAdd: 'by hand',
  hasTakenReceipt: true,
  mayNotify: null,
  saidNo: [],
};
const INSTALLED: Device = { ...PHONE, isInstalled: true, mayNotify: 'default' };

describe('what ypuf offers on a phone', () => {
  it.each<[string, Device, string | null]>([
    ['its icon, after the first receipt', PHONE, 'icon'],
    ['nothing before that', { ...PHONE, hasTakenReceipt: false }, null],
    ['nothing on a computer', { ...PHONE, isPhone: false }, null],
    ['nothing in a browser that can’t add it', { ...PHONE, howToAdd: null }, null],
    ['its icon only once', { ...PHONE, saidNo: ['icon'] }, null],
    ['notifications, once somebody opens it from the icon', INSTALLED, 'notifications'],
    ['notifications there without a receipt', { ...INSTALLED, hasTakenReceipt: false }, 'notifications'],
    ['notifications only once', { ...INSTALLED, saidNo: ['icon', 'notifications'] }, null],
    ['nothing once they are on', { ...INSTALLED, mayNotify: 'granted' }, null],
    ['nothing when the phone blocks them', { ...INSTALLED, mayNotify: 'denied' }, null],
    ['nothing when the phone can’t show them', { ...INSTALLED, mayNotify: null }, null],
  ])('%s', (_, device, offer) => {
    expect(invitationFor(device)).toBe(offer);
  });
});
