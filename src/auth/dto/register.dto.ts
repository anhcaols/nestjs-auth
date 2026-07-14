import { Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { normalizeEmail } from '../../common/utils/email.util';

export class RegisterDto {
  @ApiProperty({ example: 'user@example.com' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizeEmail(value) : value,
  )
  @IsEmail()
  declare email: string;

  @ApiProperty({ example: 'StrongPassword123!', minLength: 6 })
  @IsString()
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d])\S{6,}$/, {
    message:
      'Mật khẩu phải có ít nhất 6 ký tự, chữ hoa, chữ thường, số và ký tự đặc biệt',
  })
  declare password: string;

  @ApiPropertyOptional({ example: 'The' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  firstName?: string;
  @ApiPropertyOptional({ example: 'Anh' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  lastName?: string;
}
