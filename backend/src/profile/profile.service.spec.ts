import { ProfileService } from './profile.service';
import type { SaveProfileInput } from './profile.models';

/**
 * Regression: the social-links save sends only names + links. Fields it does
 * not send must keep their stored values, not be nulled by omission.
 */
describe('ProfileService.save — omitted fields', () => {
  const before = {
    id: 7n,
    username: 'samy',
    email: 'samy@example.com',
    firstName: 'Samy',
    lastName: 'Joe',
    phone: '+201007415987',
    avatar: 'a.png',
    banner: 'b.png',
    countryCode: 'EG',
    timezone: 'Africa/Cairo',
  };

  function setup() {
    const update = jest.fn().mockResolvedValue(undefined);
    const tx = {
      user: { update },
      userSocial: { deleteMany: jest.fn(), upsert: jest.fn() },
    };
    const prisma = {
      user: { findFirst: jest.fn().mockResolvedValue(before) },
      $transaction: jest.fn((fn: (t: typeof tx) => Promise<void>) => fn(tx)),
    };
    const cache = {
      version: jest.fn().mockResolvedValue(1),
      del: jest.fn(),
      bumpVersion: jest.fn(),
    };
    const authz = { hasAll: jest.fn().mockResolvedValue(false) };
    const activity = { record: jest.fn() };
    const svc = new ProfileService(prisma as never, cache as never, authz as never, activity as never);
    return { svc, update };
  }

  it('social-links save keeps phone, avatar, banner and country', async () => {
    const { svc, update } = setup();
    await svc.save(
      { firstName: 'Samy', lastName: 'Joe', socials: [] } as SaveProfileInput,
      7n,
    );
    expect(update.mock.calls[0][0].data).toMatchObject({
      phone: '+201007415987',
      avatar: 'a.png',
      banner: 'b.png',
      countryCode: 'EG',
    });
  });

  it('an explicit "" still clears, and a sent phone is normalized', async () => {
    const { svc, update } = setup();
    await svc.save(
      {
        firstName: 'Samy',
        lastName: 'Joe',
        phone: '01007415822',
        phoneDialCode: '20',
        avatar: '',
        banner: '',
        countryCode: 'EG',
      } as SaveProfileInput,
      7n,
    );
    expect(update.mock.calls[0][0].data).toMatchObject({
      phone: '+201007415822',
      avatar: null,
      banner: null,
      countryCode: 'EG',
    });
  });
});
