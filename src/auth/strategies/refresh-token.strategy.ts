import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Request } from 'express';
import { Strategy } from 'passport-jwt';
import { UserStatus } from '../../users/schemas/user.schema';
import { UsersService } from '../../users/users.service';
import { RefreshAuthenticatedUser } from '../interfaces/authenticated-user.interface';
import { RefreshTokenPayload } from '../interfaces/jwt-payload.interface';

function cookieExtractor(name: string): (request: Request) => string | null {
  return (request: Request): string | null => {
    const cookies: unknown = request.cookies;
    if (typeof cookies !== 'object' || cookies === null) return null;
    const value = (cookies as Record<string, unknown>)[name];
    return typeof value === 'string' ? value : null;
  };
}

@Injectable()
export class RefreshTokenStrategy extends PassportStrategy(
  Strategy,
  'refresh',
) {
  private readonly cookieName: string;

  constructor(
    private readonly users: UsersService,
    config: ConfigService,
  ) {
    const cookieName = config.getOrThrow<string>('app.cookie.name');
    super({
      passReqToCallback: true,
      jwtFromRequest: cookieExtractor(cookieName),
      secretOrKey: config.getOrThrow<string>('auth.refreshSecret'),
      issuer: config.getOrThrow<string>('auth.issuer'),
      audience: config.getOrThrow<string>('auth.audience'),
      ignoreExpiration: false,
    });
    this.cookieName = cookieName;
  }
  async validate(
    request: Request,
    payload: RefreshTokenPayload,
  ): Promise<RefreshAuthenticatedUser> {
    if (payload.type !== 'refresh' || !payload.jti || !payload.familyId)
      throw new UnauthorizedException('Refresh token không hợp lệ');
    const user = await this.users.findById(payload.sub);
    if (!user) throw new UnauthorizedException('Refresh token không hợp lệ');
    if (user.status === UserStatus.BLOCKED)
      throw new ForbiddenException('Tài khoản đã bị khóa');
    const rawToken = cookieExtractor(this.cookieName)(request);
    if (!rawToken)
      throw new UnauthorizedException('Refresh token không hợp lệ');
    return { user, payload, rawToken };
  }
}
