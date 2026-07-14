import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { User } from '../../users/schemas/user.schema';

@Schema({ collection: 'refresh_sessions', timestamps: true })
export class RefreshSession {
  @Prop({ type: Types.ObjectId, ref: User.name, required: true })
  declare userId: Types.ObjectId;
  @Prop({ required: true }) declare tokenId: string;
  @Prop({ required: true, select: false }) declare tokenHash: string;
  @Prop({ required: true }) declare familyId: string;
  @Prop({ required: true }) declare expiresAt: Date;
  @Prop({ type: Date, default: null }) declare revokedAt: Date | null;
  @Prop({ type: String, default: null }) declare replacedByTokenId:
    string | null;
  @Prop({ type: String, default: null }) declare userAgent: string | null;
  @Prop({ type: String, default: null }) declare ipAddress: string | null;
  declare createdAt: Date;
  declare updatedAt: Date;
}

export type RefreshSessionDocument = HydratedDocument<RefreshSession>;
export const RefreshSessionSchema =
  SchemaFactory.createForClass(RefreshSession);
RefreshSessionSchema.index({ tokenId: 1 }, { unique: true });
RefreshSessionSchema.index({ userId: 1 });
RefreshSessionSchema.index({ familyId: 1 });
RefreshSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
