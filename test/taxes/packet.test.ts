import { describe, expect, it } from 'vitest';
import { buildCase } from '../../src/server/taxes/case.ts';
import { buildPacket, type Packet, packetText } from '../../src/shared/packet.ts';
import { HOME, neighborsAt } from './homes.ts';

function packetFor(owners: string[] = ['Made Up Homes LLC']): Packet {
  const { closeness, opinion, gapPercent, ...rest } = buildCase(
    HOME,
    neighborsAt([120, 125, 130, 135, 140]),
    2,
  );
  if (!closeness || opinion === null || gapPercent === null) throw new Error('The example needs a case');
  return buildPacket({ ...rest, closeness, opinion, gapPercent, owners });
}

describe('the packet', () => {
  it('has what makes a protest count: who, which property, and why', () => {
    // #when
    const text = packetText(packetFor());
    // #then
    expect(
      ['Made Up Homes LLC', 'Account: 900000', '41.43(b)(3)', 'Signature:'].filter(
        (part) => !text.includes(part),
      ),
    ).toEqual([]);
  });

  it('leaves a line to write on when the owner is not known', () => {
    expect(packetText(packetFor([]))).toContain('Owner: ____');
  });

  it("asks for the median, and shows the district's value next to it", () => {
    expect(packetText(packetFor())).toContain(
      "District's market value: $400,000\nOwner's opinion of value: $360,000",
    );
  });

  it('shows the math for every home', () => {
    // #when
    const text = packetText(packetFor());
    // #then
    expect(text).toContain(
      '1. 4300 MADEUP LN (account 900001)\n   2,000 sq ft, built 1998. Building $240,000, land $100,000, market value $340,000.\n   $120.00 a square foot. Adjusted value $340,000.',
    );
  });

  it('says by which rules the homes were chosen', () => {
    expect(packetFor().method[1]).toContain(
      'living area within 25%, and built within 15 years. All 5 homes that fit are here.',
    );
  });

  it('says who it goes to', () => {
    expect(packetFor().sendTo).toEqual([
      'Travis Central Appraisal District',
      'PO Box 149012',
      'Austin TX 78714',
    ]);
  });
});
