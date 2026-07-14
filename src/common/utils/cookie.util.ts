import { ConfigService } from '@nestjs/config';
import { CookieOptions, Response } from 'express';
import { REFRESH_COOKIE_PATH } from '../../auth/auth.constants';
import { SameSite } from '../../config/app.config';

export function refreshCookieOptions(
  config: ConfigService,
  maxAge: number,
): CookieOptions {
  return {
    httpOnly: true,
    secure: config.getOrThrow<boolean>('app.cookie.secure'),
    sameSite: config.getOrThrow<SameSite>('app.cookie.sameSite'),
    path: REFRESH_COOKIE_PATH,
    maxAge,
  };
}

export function setRefreshCookie(
  response: Response,
  config: ConfigService,
  token: string,
  maxAge: number,
): void {
  response.cookie(
    config.getOrThrow<string>('app.cookie.name'),
    token,
    refreshCookieOptions(config, maxAge),
  );
}

export function clearRefreshCookie(
  response: Response,
  config: ConfigService,
): void {
  const options = refreshCookieOptions(config, 0);
  delete options.maxAge;
  response.clearCookie(config.getOrThrow<string>('app.cookie.name'), options);
}
