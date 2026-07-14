import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { RegisterDto } from './register.dto';

describe('RegisterDto', () => {
  it('normalizes email without changing the password', async () => {
    const dto = plainToInstance(RegisterDto, {
      email: ' User@Example.COM ',
      password: 'StrongPassword123!',
    });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.email).toBe('user@example.com');
    expect(dto.password).toBe('StrongPassword123!');
  });
  it.each([
    'short',
    'alllowercase123!',
    'ALLUPPERCASE123!',
    'NoSpecialCharacter123',
  ])('rejects weak password %s', async (password) => {
    const dto = plainToInstance(RegisterDto, {
      email: 'user@example.com',
      password,
    });
    expect(await validate(dto)).not.toHaveLength(0);
  });
});
