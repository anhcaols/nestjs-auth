import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

@Injectable()
export class GoogleAuthGuard extends AuthGuard('google') {
  getAuthenticateOptions(): {
    scope: string[];
    session: boolean;
    prompt: 'select_account';
  } {
    return {
      scope: ['email', 'profile'],
      session: false,
      prompt: 'select_account',
    };
  }
}
