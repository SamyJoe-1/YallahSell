import { AuthService } from './auth.service';

function make(verifiedAt: Date | null, promotedCount = 1) {
  const prisma = {
    user: {
      findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 1n, email: 'a@b.co', emailVerifiedAt: verifiedAt }),
      updateMany: jest.fn().mockResolvedValue({ count: promotedCount }),
    },
    authLog: { create: jest.fn() },
    $transaction: jest.fn((ops: Promise<unknown>[]) => Promise.all(ops)),
  };
  const otp = { issue: jest.fn(), verify: jest.fn() };
  const cache = { version: jest.fn().mockResolvedValue(3), del: jest.fn(), bumpVersion: jest.fn() };
  const announceNewUser = jest.fn();
  const service: AuthService = Object.assign(Object.create(AuthService.prototype), {
    prisma, otp, cache, announceNewUser, throttle: { hit: jest.fn() },
  });
  return { service, prisma, otp, cache, announceNewUser };
}

describe('confirm email from /account', () => {
  it('sends a code to an unverified user', async () => {
    const { service, otp } = make(null);
    await service.sendMyEmailVerification(1n);
    expect(otp.issue).toHaveBeenCalledWith('a@b.co', 'email_verify', 1n);
  });

  it('refuses to send when already verified', async () => {
    const { service, otp } = make(new Date());
    await expect(service.sendMyEmailVerification(1n)).rejects.toThrow('already verified');
    expect(otp.issue).not.toHaveBeenCalled();
  });

  it('verifies, promotes only drafts, drops caches and announces once', async () => {
    const { service, prisma, cache, announceNewUser } = make(null);
    await service.confirmMyEmail(1n, '123456', {});
    expect(prisma.user.updateMany).toHaveBeenCalledWith({ where: { id: 1n, status: 'draft' }, data: { status: 'active' } });
    expect(cache.del).toHaveBeenCalledWith('auth:v3:me:u1', 'auth:v3:profile:u1');
    expect(announceNewUser).toHaveBeenCalledTimes(1);
  });

  it('does not announce a user who was not a draft', async () => {
    const { service, announceNewUser } = make(null, 0);
    await service.confirmMyEmail(1n, '123456', {});
    expect(announceNewUser).not.toHaveBeenCalled();
  });

  it('writes nothing when the code is wrong', async () => {
    const { service, prisma, otp } = make(null);
    otp.verify.mockRejectedValue(new Error('Incorrect code.'));
    await expect(service.confirmMyEmail(1n, '000000', {})).rejects.toThrow('Incorrect code.');
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });
});
