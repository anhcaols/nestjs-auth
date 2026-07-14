import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Model } from 'mongoose';
import {
  RefreshSession,
  RefreshSessionDocument,
} from './schemas/refresh-session.schema';
import { SessionsService } from './sessions.service';

interface SessionModelMock {
  findOne: jest.Mock;
  updateMany: jest.Mock;
}

function session(
  overrides: Partial<RefreshSessionDocument> = {},
): RefreshSessionDocument {
  return {
    tokenId: 'token-id',
    tokenHash: '',
    familyId: 'family-id',
    expiresAt: new Date(Date.now() + 60_000),
    revokedAt: null,
    replacedByTokenId: null,
    ...overrides,
  } as unknown as RefreshSessionDocument;
}

describe('SessionsService', () => {
  let model: SessionModelMock;
  let service: SessionsService;

  beforeEach(() => {
    model = { findOne: jest.fn(), updateMany: jest.fn() };
    const config = new ConfigService({
      auth: { refreshSecret: 'test-refresh-secret' },
    });
    service = new SessionsService(
      model as unknown as Model<RefreshSession>,
      config,
    );
  });

  it('stores a deterministic HMAC without retaining the raw token', () => {
    const digest = service.hashToken('raw-token');
    expect(digest).toHaveLength(64);
    expect(digest).not.toContain('raw-token');
    expect(service.hashToken('raw-token')).toBe(digest);
  });

  it('accepts only a matching, active and unexpired token', async () => {
    const stored = session({ tokenHash: service.hashToken('raw-token') });
    model.findOne.mockReturnValue({
      select: () => ({ exec: () => Promise.resolve(stored) }),
    });
    await expect(service.validate('token-id', 'raw-token')).resolves.toBe(
      stored,
    );
    await expect(
      service.validate('token-id', 'wrong-token'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects expiry even before the MongoDB TTL worker deletes the document', async () => {
    const stored = session({
      tokenHash: service.hashToken('raw-token'),
      expiresAt: new Date(Date.now() - 1),
    });
    model.findOne.mockReturnValue({
      select: () => ({ exec: () => Promise.resolve(stored) }),
    });
    await expect(
      service.validate('token-id', 'raw-token'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('revokes the complete family when a rotated token is reused', async () => {
    const stored = session({
      revokedAt: new Date(),
      replacedByTokenId: 'replacement',
    });
    model.findOne.mockReturnValue({
      select: () => ({ exec: () => Promise.resolve(stored) }),
    });
    model.updateMany.mockReturnValue({
      exec: () => Promise.resolve({ modifiedCount: 2 }),
    });
    await expect(
      service.validate('token-id', 'raw-token'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(model.updateMany).toHaveBeenCalledWith(
      { familyId: 'family-id', revokedAt: null },
      { $set: { revokedAt: expect.any(Date) as Date } },
    );
  });
});
