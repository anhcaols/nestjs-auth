import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export enum UserStatus {
  ACTIVE = 'ACTIVE',
  BLOCKED = 'BLOCKED',
}

@Schema({ collection: 'users', timestamps: true })
export class User {
  @Prop({ required: true, trim: true, lowercase: true }) declare email: string;
  @Prop({ type: String, default: null, select: false }) declare passwordHash:
    string | null;
  @Prop({ type: String, default: null }) declare firstName: string | null;
  @Prop({ type: String, default: null }) declare lastName: string | null;
  @Prop({ type: String, default: null }) declare avatarUrl: string | null;
  @Prop({ type: String, default: null }) declare googleId: string | null;
  @Prop({ default: false }) declare emailVerified: boolean;
  @Prop({ type: String, enum: UserStatus, default: UserStatus.ACTIVE })
  declare status: UserStatus;
  @Prop({ type: Date, default: null }) declare lastLoginAt: Date | null;
  declare createdAt: Date;
  declare updatedAt: Date;
}

export type UserDocument = HydratedDocument<User>;
export const UserSchema = SchemaFactory.createForClass(User);
UserSchema.index({ email: 1 }, { unique: true });
UserSchema.index(
  { googleId: 1 },
  { unique: true, partialFilterExpression: { googleId: { $type: 'string' } } },
);
