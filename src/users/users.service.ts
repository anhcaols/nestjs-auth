import { ConflictException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, Types } from 'mongoose';
import { normalizeEmail } from '../common/utils/email.util';
import { isMongoDuplicateKeyError } from '../common/utils/mongo-error.util';
import { GoogleUserProfile } from '../auth/interfaces/google-profile.interface';
import { User, UserDocument, UserStatus } from './schemas/user.schema';

export interface CreateLocalUserInput {
  email: string;
  passwordHash: string;
  firstName?: string;
  lastName?: string;
}

@Injectable()
export class UsersService {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<User>,
  ) {}

  findById(id: string): Promise<UserDocument | null> {
    if (!Types.ObjectId.isValid(id)) return Promise.resolve(null);
    return this.userModel.findById(id).exec();
  }

  findByEmail(
    email: string,
    withPassword = false,
  ): Promise<UserDocument | null> {
    const query = this.userModel.findOne({ email: normalizeEmail(email) });
    if (withPassword) query.select('+passwordHash');
    return query.exec();
  }

  findByGoogleId(googleId: string): Promise<UserDocument | null> {
    return this.userModel.findOne({ googleId }).exec();
  }

  async createLocal(input: CreateLocalUserInput): Promise<UserDocument> {
    try {
      return await this.userModel.create({
        ...input,
        email: normalizeEmail(input.email),
      });
    } catch (error: unknown) {
      if (isMongoDuplicateKeyError(error))
        throw new ConflictException('Email đã được sử dụng');
      throw error;
    }
  }

  async touchLogin(user: UserDocument): Promise<UserDocument> {
    user.lastLoginAt = new Date();
    return user.save();
  }

  async createGoogle(profile: GoogleUserProfile): Promise<UserDocument> {
    return this.userModel.create({
      ...profile,
      passwordHash: null,
      status: UserStatus.ACTIVE,
    });
  }

  async linkGoogle(
    user: UserDocument,
    profile: GoogleUserProfile,
  ): Promise<UserDocument> {
    if (user.googleId && user.googleId !== profile.googleId) {
      throw new ConflictException('Không thể liên kết tài khoản Google');
    }
    user.googleId = profile.googleId;
    user.emailVerified = true;
    user.firstName ??= profile.firstName;
    user.lastName ??= profile.lastName;
    user.avatarUrl ??= profile.avatarUrl;
    return user.save();
  }

  async findGoogleRaceWinner(
    profile: GoogleUserProfile,
  ): Promise<UserDocument | null> {
    const filter: FilterQuery<User> = {
      $or: [{ googleId: profile.googleId }, { email: profile.email }],
    };
    return this.userModel.findOne(filter).exec();
  }
}
