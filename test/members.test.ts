import { describe, expect, it } from 'vitest';
import { addMember, asPerson, createUser, errorCode, NOW, propertyInput, sentEmails } from './support.ts';

describe('invitations', () => {
  it('lets the invited person join with the invited role', async () => {
    const sam = await createUser();
    const ana = await createUser('Ana');
    const invitation = await asPerson(sam)('invite_member', {
      clusterId: sam.clusterId,
      email: ana.email.toUpperCase(),
      role: 'manager',
    });
    const account = await asPerson(ana)('get_account');
    expect(account.invitations).toMatchObject([
      { id: invitation.id, role: 'manager', clusterName: 'My rentals' },
    ]);
    await asPerson(ana)('accept_invitation', { invitationId: invitation.id });
    const { clusters, invitations } = await asPerson(ana)('get_account');
    expect(clusters).toContainEqual({
      id: sam.clusterId,
      name: 'My rentals',
      role: 'manager',
      sharedBy: 'Sam',
    });
    expect(invitations).toEqual([]);
  });

  it('leaves out who shares a cluster for the person who made it', async () => {
    // #given
    const sam = await createUser();
    await addMember(sam.clusterId, await createUser('Ana'), 'admin');

    // #when
    const { clusters } = await asPerson(sam)('get_account');

    // #then
    expect(clusters).toEqual([{ id: sam.clusterId, name: 'My rentals', role: 'admin', sharedBy: null }]);
  });

  it('emails the invited person without a secret link', async () => {
    const sam = await createUser();
    await asPerson(sam)('invite_member', {
      clusterId: sam.clusterId,
      email: 'kim@example.com',
      role: 'viewer',
    });
    const message = sentEmails.findLast((m) => m.to === 'kim@example.com');
    expect(message?.text).toContain('Sign in with this email address');
  });

  it('cannot be accepted by someone else', async () => {
    const sam = await createUser();
    const ana = await createUser('Ana');
    const invitation = await asPerson(sam)('invite_member', {
      clusterId: sam.clusterId,
      email: 'other@example.com',
      role: 'admin',
    });
    expect(await errorCode(asPerson(ana)('accept_invitation', { invitationId: invitation.id }))).toBe(
      'not_found',
    );
  });

  it('cannot be accepted from an unverified email address', async () => {
    const sam = await createUser();
    const ana = await createUser('Ana', { emailVerified: false });
    const invitation = await asPerson(sam)('invite_member', {
      clusterId: sam.clusterId,
      email: ana.email,
      role: 'viewer',
    });
    expect(await errorCode(asPerson(ana)('accept_invitation', { invitationId: invitation.id }))).toBe(
      'not_found',
    );
  });

  it('stops working once revoked', async () => {
    const sam = await createUser();
    const ana = await createUser('Ana');
    const { id } = await asPerson(sam)('invite_member', {
      clusterId: sam.clusterId,
      email: ana.email,
      role: 'viewer',
    });
    await asPerson(sam)('revoke_invitation', { invitationId: id });
    expect(await errorCode(asPerson(ana)('accept_invitation', { invitationId: id }))).toBe('not_found');
  });

  it('refuses a second invitation while one is waiting', async () => {
    const sam = await createUser();
    const invite = () =>
      asPerson(sam)('invite_member', { clusterId: sam.clusterId, email: 'lee@example.com', role: 'viewer' });
    await invite();
    expect(await errorCode(invite())).toBe('conflict');
  });

  it('refuses to invite someone who is already in the cluster', async () => {
    const sam = await createUser();
    const attempt = asPerson(sam)('invite_member', {
      clusterId: sam.clusterId,
      email: sam.email,
      role: 'viewer',
    });
    expect(await errorCode(attempt)).toBe('conflict');
  });

  it('limits how many invitations one person can send in a day', async () => {
    const sam = await createUser();
    const invite = (n: number, now = NOW) =>
      asPerson(sam, { now })('invite_member', {
        clusterId: sam.clusterId,
        email: `guest${n}@example.com`,
        role: 'viewer',
      });
    for (let i = 0; i < 20; i++) await invite(i);
    expect(await errorCode(invite(20))).toBe('limit_reached');
    const nextDay = new Date(NOW.getTime() + 25 * 60 * 60 * 1000);
    expect(await errorCode(invite(20, nextDay))).toBe('no error');
  });
});

describe('members', () => {
  it('always leaves a cluster with an admin', async () => {
    const sam = await createUser();
    const call = asPerson(sam);
    const { clusterId } = sam;
    expect(await errorCode(call('leave_cluster', { clusterId }))).toBe('conflict');
    expect(await errorCode(call('remove_member', { clusterId, userId: sam.id }))).toBe('conflict');
    expect(await errorCode(call('change_member_role', { clusterId, userId: sam.id, role: 'viewer' }))).toBe(
      'conflict',
    );
  });

  it('lets an admin step down once there is another', async () => {
    const sam = await createUser();
    const ana = await createUser('Ana');
    await addMember(sam.clusterId, ana, 'admin');
    await asPerson(sam)('leave_cluster', { clusterId: sam.clusterId });
    expect(await errorCode(asPerson(sam)('list_members', { clusterId: sam.clusterId }))).toBe('not_found');
  });

  it('will not remove someone whose properties are still there', async () => {
    const sam = await createUser();
    const ana = await createUser('Ana');
    await addMember(sam.clusterId, ana, 'manager');
    const property = await asPerson(ana)('create_property', propertyInput(sam.clusterId));
    const remove = () => asPerson(sam)('remove_member', { clusterId: sam.clusterId, userId: ana.id });
    expect(await errorCode(remove())).toBe('conflict');
    await asPerson(sam)('transfer_property', { propertyId: property.id, toUserId: sam.id });
    expect(await errorCode(remove())).toBe('no error');
  });

  it('lists who has an invitation waiting', async () => {
    const sam = await createUser();
    const { clusterId } = sam;
    await asPerson(sam)('invite_member', { clusterId, email: 'pat@example.com', role: 'viewer' });
    expect((await asPerson(sam)('list_members', { clusterId })).invitations).toMatchObject([
      { email: 'pat@example.com', role: 'viewer' },
    ]);
  });

  it('deletes everything in a deleted cluster', async () => {
    const sam = await createUser();
    const call = asPerson(sam);
    const property = await call('create_property', propertyInput(sam.clusterId));
    await call('delete_cluster', { clusterId: sam.clusterId });
    expect(await errorCode(call('get_property', { propertyId: property.id }))).toBe('not_found');
    expect(await call('get_account')).toMatchObject({ clusters: [], propertiesUsed: 0 });
  });
});
