export type Invitation = 'icon' | 'notifications';

export interface Device {
  isPhone: boolean;
  /** Somebody opened ypuf from its icon on the home screen. */
  isInstalled: boolean;
  /** Android adds the icon after one tap, and an iPhone only lets people do it themselves. Null when neither works. */
  howToAdd: 'one tap' | 'by hand' | null;
  hasTakenReceipt: boolean;
  /** Null when this browser can't show notifications. */
  mayNotify: 'default' | 'granted' | 'denied' | null;
  saidNo: Invitation[];
}

/**
 * What to offer now. Each is offered once: the icon after the first receipt on a phone, and notifications when
 * somebody opens ypuf from that icon, because an iPhone only allows them there.
 */
export function invitationFor(device: Device): Invitation | null {
  const { isPhone, isInstalled, howToAdd, hasTakenReceipt, mayNotify, saidNo } = device;
  const offer = isInstalled
    ? mayNotify === 'default' && 'notifications'
    : isPhone && howToAdd !== null && hasTakenReceipt && 'icon';
  return offer && !saidNo.includes(offer) ? offer : null;
}
