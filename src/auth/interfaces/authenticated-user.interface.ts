import type { UserDocument } from '../../users/schemas/user.schema';
import type { RefreshTokenPayload } from './jwt-payload.interface';

export interface RefreshAuthenticatedUser {
  user: UserDocument;
  payload: RefreshTokenPayload;
  rawToken: string;
}
