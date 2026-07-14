import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { UserDocument, UserStatus } from '../../users/schemas/user.schema';

export class UserResponseDto {
  @ApiProperty() declare id: string;
  @ApiProperty() declare email: string;
  @ApiPropertyOptional({ nullable: true }) declare firstName: string | null;
  @ApiPropertyOptional({ nullable: true }) declare lastName: string | null;
  @ApiPropertyOptional({ nullable: true }) declare avatarUrl: string | null;
  @ApiProperty() declare emailVerified: boolean;
  @ApiProperty({ enum: UserStatus }) declare status: UserStatus;
  @ApiProperty() declare createdAt: Date;

  static fromDocument(user: UserDocument): UserResponseDto {
    return {
      id: user._id.toString(),
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      avatarUrl: user.avatarUrl,
      emailVerified: user.emailVerified,
      status: user.status,
      createdAt: user.createdAt,
    };
  }
}
