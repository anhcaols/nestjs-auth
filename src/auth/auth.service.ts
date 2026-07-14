import {
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { compare, hash } from 'bcrypt';
import { randomUUID } from 'crypto';
import { isMongoDuplicateKeyError } from '../common/utils/mongo-error.util';
import { durationToSeconds } from '../common/utils/duration.util';
import { SessionsService } from '../sessions/sessions.service';
import { UserDocument, UserStatus } from '../users/schemas/user.schema';
import { UsersService } from '../users/users.service';
import { ACCESS_TOKEN_EXPIRES_SECONDS, AUTH_ERROR } from './auth.constants';
import { AuthResponseDto } from './dto/auth-response.dto';
import { RegisterDto } from './dto/register.dto';
import { UserResponseDto } from './dto/user-response.dto';
import { GoogleUserProfile } from './interfaces/google-profile.interface';
import {
  AccessTokenPayload,
  RefreshTokenPayload,
} from './interfaces/jwt-payload.interface';
import { RequestMetadata } from './interfaces/request-metadata.interface';

export interface IssuedAuthentication {
  response: AuthResponseDto;
  refreshToken: string;
  refreshMaxAge: number;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly sessions: SessionsService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async register(
    dto: RegisterDto,
    metadata: RequestMetadata,
  ): Promise<IssuedAuthentication> {
    if (await this.users.findByEmail(dto.email))
      throw new ConflictException('Email đã được sử dụng');
    const passwordHash = await hash(
      dto.password,
      this.config.getOrThrow<number>('auth.bcryptRounds'),
    );
    const user = await this.users.createLocal({ ...dto, passwordHash });
    return this.issueAuthentication(user, metadata);
  }

  async validateLocal(email: string, password: string): Promise<UserDocument> {
    const user = await this.users.findByEmail(email, true);
    if (!user?.passwordHash || !(await compare(password, user.passwordHash))) {
      throw new UnauthorizedException(AUTH_ERROR);
    }
    this.assertActive(user);
    return this.users.touchLogin(user);
  }

  async login(
    user: UserDocument,
    metadata: RequestMetadata,
  ): Promise<IssuedAuthentication> {
    return this.issueAuthentication(user, metadata);
  }

  async authenticateGoogle(profile: GoogleUserProfile): Promise<UserDocument> {
    if (!profile.email || !profile.emailVerified)
      throw new UnauthorizedException('Google email chưa được xác thực');
    const byGoogleId = await this.users.findByGoogleId(profile.googleId);
    if (byGoogleId) {
      if (byGoogleId.email !== profile.email)
        throw new ConflictException('Xung đột tài khoản Google');
      this.assertActive(byGoogleId);
      if (!byGoogleId.avatarUrl && profile.avatarUrl)
        byGoogleId.avatarUrl = profile.avatarUrl;
      return this.users.touchLogin(byGoogleId);
    }

    const byEmail = await this.users.findByEmail(profile.email);
    if (byEmail) {
      this.assertActive(byEmail);
      const linked = await this.users.linkGoogle(byEmail, profile);
      return this.users.touchLogin(linked);
    }

    try {
      return await this.users.touchLogin(
        await this.users.createGoogle(profile),
      );
    } catch (error: unknown) {
      if (!isMongoDuplicateKeyError(error)) throw error;
      const winner = await this.users.findGoogleRaceWinner(profile);
      if (
        !winner ||
        winner.email !== profile.email ||
        (winner.googleId && winner.googleId !== profile.googleId)
      ) {
        throw new ConflictException('Xung đột liên kết tài khoản Google');
      }
      this.assertActive(winner);
      const linked = winner.googleId
        ? winner
        : await this.users.linkGoogle(winner, profile);
      return this.users.touchLogin(linked);
    }
  }

  async refresh(
    user: UserDocument,
    oldPayload: RefreshTokenPayload,
    rawToken: string,
    metadata: RequestMetadata,
  ): Promise<IssuedAuthentication> {
    await this.sessions.validate(oldPayload.jti, rawToken);
    const issued = await this.buildTokens(user, oldPayload.familyId);
    await this.sessions.rotate(oldPayload.jti, {
      userId: user._id.toString(),
      tokenId: issued.payload.jti,
      familyId: oldPayload.familyId,
      rawToken: issued.refreshToken,
      expiresAt: issued.expiresAt,
      ...metadata,
    });
    return {
      response: this.response(user, issued.accessToken),
      refreshToken: issued.refreshToken,
      refreshMaxAge: issued.maxAge,
    };
  }

  revoke(tokenId: string): Promise<void> {
    return this.sessions.revoke(tokenId);
  }

  private async issueAuthentication(
    user: UserDocument,
    metadata: RequestMetadata,
  ): Promise<IssuedAuthentication> {
    const issued = await this.buildTokens(user, randomUUID());
    await this.sessions.create({
      userId: user._id.toString(),
      tokenId: issued.payload.jti,
      familyId: issued.payload.familyId,
      rawToken: issued.refreshToken,
      expiresAt: issued.expiresAt,
      ...metadata,
    });
    return {
      response: this.response(user, issued.accessToken),
      refreshToken: issued.refreshToken,
      refreshMaxAge: issued.maxAge,
    };
  }

  private async buildTokens(user: UserDocument, familyId: string) {
    const refreshSeconds = durationToSeconds(
      this.config.getOrThrow<string>('auth.refreshExpiresIn'),
    );
    const accessPayload: AccessTokenPayload = {
      sub: user._id.toString(),
      email: user.email,
      type: 'access',
    };
    const refreshPayload: RefreshTokenPayload = {
      sub: user._id.toString(),
      jti: randomUUID(),
      familyId,
      type: 'refresh',
    };
    const common = {
      issuer: this.config.getOrThrow<string>('auth.issuer'),
      audience: this.config.getOrThrow<string>('auth.audience'),
    };
    const [accessToken, refreshToken] = await Promise.all([
      this.jwt.signAsync(accessPayload, {
        ...common,
        secret: this.config.getOrThrow<string>('auth.accessSecret'),
        expiresIn: ACCESS_TOKEN_EXPIRES_SECONDS,
      }),
      this.jwt.signAsync(refreshPayload, {
        ...common,
        secret: this.config.getOrThrow<string>('auth.refreshSecret'),
        expiresIn: refreshSeconds,
      }),
    ]);
    return {
      accessToken,
      refreshToken,
      payload: refreshPayload,
      maxAge: refreshSeconds * 1000,
      expiresAt: new Date(Date.now() + refreshSeconds * 1000),
    };
  }

  private response(user: UserDocument, accessToken: string): AuthResponseDto {
    return {
      data: {
        user: UserResponseDto.fromDocument(user),
        accessToken,
        expiresIn: ACCESS_TOKEN_EXPIRES_SECONDS,
      },
    };
  }

  private assertActive(user: UserDocument): void {
    if (user.status === UserStatus.BLOCKED)
      throw new ForbiddenException('Tài khoản đã bị khóa');
  }
}
