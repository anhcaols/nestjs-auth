import { registerAs } from '@nestjs/config';

export type SameSite = 'lax' | 'strict' | 'none';

export default registerAs('app', () => ({
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 3000),
  frontendUrl: process.env.FRONTEND_URL,
  cookie: {
    name: process.env.REFRESH_COOKIE_NAME ?? 'refresh_token',
    secure: process.env.COOKIE_SECURE === 'true',
    sameSite: (process.env.COOKIE_SAME_SITE ?? 'lax') as SameSite,
  },
}));
