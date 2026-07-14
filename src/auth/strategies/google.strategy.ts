import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Profile, Strategy, VerifyCallback } from 'passport-google-oauth20';
import { normalizeEmail } from '../../common/utils/email.util';
import { UserDocument } from '../../users/schemas/user.schema';
import { AuthService } from '../auth.service';
import { GoogleUserProfile } from '../interfaces/google-profile.interface';

function isEmailVerified(profile: Profile): boolean {
  const raw: unknown = profile._json;
  return (
    typeof raw === 'object' &&
    raw !== null &&
    'email_verified' in raw &&
    raw.email_verified === true
  );
}

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor(
    private readonly auth: AuthService,
    config: ConfigService,
  ) {
    super({
      clientID: config.getOrThrow<string>('auth.google.clientId'),
      clientSecret: config.getOrThrow<string>('auth.google.clientSecret'),
      callbackURL: config.getOrThrow<string>('auth.google.callbackUrl'),
      scope: ['email', 'profile'],
    });
  }

  async validate(
    _accessToken: string,
    _refreshToken: string,
    profile: Profile,
    done: VerifyCallback,
  ): Promise<void> {
    try {
      const email = profile.emails?.[0]?.value;
      if (!email)
        throw new UnauthorizedException('Google không cung cấp email');
      const googleProfile: GoogleUserProfile = {
        googleId: profile.id,
        email: normalizeEmail(email),
        firstName: profile.name?.givenName ?? null,
        lastName: profile.name?.familyName ?? null,
        avatarUrl: profile.photos?.[0]?.value ?? null,
        emailVerified: isEmailVerified(profile),
      };
      const user: UserDocument =
        await this.auth.authenticateGoogle(googleProfile);
      done(null, user);
    } catch (error: unknown) {
      done(
        error instanceof Error
          ? error
          : new Error('Google authentication failed'),
      );
    }
  }
}
