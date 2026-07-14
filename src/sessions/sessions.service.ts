import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { createHmac, timingSafeEqual } from 'crypto';
import { Model, Types } from 'mongoose';
import {
  RefreshSession,
  RefreshSessionDocument,
} from './schemas/refresh-session.schema';
import { RequestMetadata } from '../auth/interfaces/request-metadata.interface';

export interface CreateSessionInput extends RequestMetadata {
  userId: string;
  tokenId: string;
  familyId: string;
  rawToken: string;
  expiresAt: Date;
}

@Injectable()
export class SessionsService {
  private readonly hashKey: string;

  constructor(
    @InjectModel(RefreshSession.name)
    private readonly sessionModel: Model<RefreshSession>,
    config: ConfigService,
  ) {
    this.hashKey = config.getOrThrow<string>('auth.refreshSecret');
  }

  hashToken(token: string): string {
    return createHmac('sha256', this.hashKey).update(token).digest('hex');
  }

  async create(input: CreateSessionInput): Promise<RefreshSessionDocument> {
    return this.sessionModel.create({
      userId: new Types.ObjectId(input.userId),
      tokenId: input.tokenId,
      tokenHash: this.hashToken(input.rawToken),
      familyId: input.familyId,
      expiresAt: input.expiresAt,
      userAgent: input.userAgent,
      ipAddress: input.ipAddress,
    });
  }

  async validate(
    tokenId: string,
    rawToken: string,
  ): Promise<RefreshSessionDocument> {
    const session = await this.sessionModel
      .findOne({ tokenId })
      .select('+tokenHash')
      .exec();
    if (!session) throw new UnauthorizedException('Refresh token không hợp lệ');

    if (session.revokedAt) {
      // A rotated token appearing again means the family may have been stolen.
      if (session.replacedByTokenId) await this.revokeFamily(session.familyId);
      throw new UnauthorizedException('Refresh token đã bị thu hồi');
    }
    if (
      session.expiresAt.getTime() <= Date.now() ||
      !this.hashMatches(session.tokenHash, rawToken)
    ) {
      throw new UnauthorizedException(
        'Refresh token không hợp lệ hoặc đã hết hạn',
      );
    }
    return session;
  }

  async rotate(
    oldTokenId: string,
    replacement: CreateSessionInput,
  ): Promise<void> {
    const revoked = await this.sessionModel
      .findOneAndUpdate(
        { tokenId: oldTokenId, revokedAt: null },
        {
          $set: {
            revokedAt: new Date(),
            replacedByTokenId: replacement.tokenId,
          },
        },
        { new: true },
      )
      .exec();
    if (!revoked) {
      const old = await this.sessionModel
        .findOne({ tokenId: oldTokenId })
        .exec();
      if (old) await this.revokeFamily(old.familyId);
      throw new UnauthorizedException(
        'Phát hiện refresh token được sử dụng lại',
      );
    }
    await this.create(replacement);
  }

  async revoke(tokenId: string): Promise<void> {
    await this.sessionModel
      .updateOne(
        { tokenId, revokedAt: null },
        { $set: { revokedAt: new Date() } },
      )
      .exec();
  }

  async revokeFamily(familyId: string): Promise<void> {
    await this.sessionModel
      .updateMany(
        { familyId, revokedAt: null },
        { $set: { revokedAt: new Date() } },
      )
      .exec();
  }

  private hashMatches(expectedHex: string, token: string): boolean {
    const expected = Buffer.from(expectedHex, 'hex');
    const actual = Buffer.from(this.hashToken(token), 'hex');
    return (
      expected.length === actual.length && timingSafeEqual(expected, actual)
    );
  }
}
