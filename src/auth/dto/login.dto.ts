import { Transform } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString } from 'class-validator';
import { normalizeEmail } from '../../common/utils/email.util';

export class LoginDto {
  @ApiProperty({ example: 'user@example.com' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizeEmail(value) : value,
  )
  @IsEmail()
  declare email: string;

  @ApiProperty({ example: 'StrongPassword123!' })
  @IsString()
  declare password: string;
}
