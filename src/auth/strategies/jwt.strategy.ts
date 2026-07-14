import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { UserDocument, UserStatus } from '../../users/schemas/user.schema';
import { UsersService } from '../../users/users.service';
import { AccessTokenPayload } from '../interfaces/jwt-payload.interface';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    private readonly users: UsersService,
    config: ConfigService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: config.getOrThrow<string>('auth.accessSecret'),
      issuer: config.getOrThrow<string>('auth.issuer'),
      audience: config.getOrThrow<string>('auth.audience'),
      ignoreExpiration: false,
    });
  }
  async validate(payload: AccessTokenPayload): Promise<UserDocument> {
    if (payload.type !== 'access')
      throw new UnauthorizedException('Access token không hợp lệ');
    const user = await this.users.findById(payload.sub);
    if (!user) throw new UnauthorizedException('Access token không hợp lệ');
    if (user.status === UserStatus.BLOCKED)
      throw new ForbiddenException('Tài khoản đã bị khóa');
    return user;
  }
}
