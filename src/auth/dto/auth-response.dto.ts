import { ApiProperty } from '@nestjs/swagger';
import { UserResponseDto } from './user-response.dto';

export class AuthDataDto {
  @ApiProperty({ type: UserResponseDto }) declare user: UserResponseDto;
  @ApiProperty() declare accessToken: string;
  @ApiProperty({ example: 900 }) declare expiresIn: number;
}

export class AuthResponseDto {
  @ApiProperty({ type: AuthDataDto }) declare data: AuthDataDto;
}
