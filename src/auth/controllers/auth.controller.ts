import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Redirect,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
// import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import type { UserDocument } from '../../users/schemas/user.schema';
import {
  clearRefreshCookie,
  setRefreshCookie,
} from '../../common/utils/cookie.util';
import { AuthService } from '../auth.service';
import { CurrentUser } from '../decorators/current-user.decorator';
import { AuthResponseDto } from '../dto/auth-response.dto';
import { LoginDto } from '../dto/login.dto';
import { RegisterDto } from '../dto/register.dto';
import { UserResponseDto } from '../dto/user-response.dto';
import { GoogleAuthGuard } from '../guards/google-auth.guard';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { LocalAuthGuard } from '../guards/local-auth.guard';
import { RefreshTokenGuard } from '../guards/refresh-token.guard';
import type { RefreshAuthenticatedUser } from '../interfaces/authenticated-user.interface';
import type { RequestMetadata } from '../interfaces/request-metadata.interface';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}

  @Post('register')
  // @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiCreatedResponse({ type: AuthResponseDto })
  @ApiConflictResponse({ description: 'Email đã được sử dụng' })
  async register(
    @Body() dto: RegisterDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthResponseDto> {
    const issued = await this.auth.register(dto, this.metadata(request));
    setRefreshCookie(
      response,
      this.config,
      issued.refreshToken,
      issued.refreshMaxAge,
    );
    return issued.response;
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @UseGuards(LocalAuthGuard)
  // @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Đăng nhập local bằng email và mật khẩu' })
  @ApiOkResponse({ type: AuthResponseDto })
  @ApiUnauthorizedResponse({
    description: 'Thông tin đăng nhập không chính xác',
  })
  async login(
    @Body() _dto: LoginDto,
    @CurrentUser() user: UserDocument,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthResponseDto> {
    const issued = await this.auth.login(user, this.metadata(request));
    setRefreshCookie(
      response,
      this.config,
      issued.refreshToken,
      issued.refreshMaxAge,
    );
    return issued.response;
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @UseGuards(RefreshTokenGuard)
  // @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiCookieAuth('refresh-token')
  @ApiOkResponse({ type: AuthResponseDto })
  async refresh(
    @Req() request: Request & { user: RefreshAuthenticatedUser },
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthResponseDto> {
    try {
      const authenticated = request.user;
      const issued = await this.auth.refresh(
        authenticated.user,
        authenticated.payload,
        authenticated.rawToken,
        this.metadata(request),
      );
      setRefreshCookie(
        response,
        this.config,
        issued.refreshToken,
        issued.refreshMaxAge,
      );
      return issued.response;
    } catch (error: unknown) {
      clearRefreshCookie(response, this.config);
      throw error;
    }
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @UseGuards(RefreshTokenGuard)
  @ApiCookieAuth('refresh-token')
  async logout(
    @Req() request: Request & { user: RefreshAuthenticatedUser },
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ data: { loggedOut: true } }> {
    await this.auth.revoke(request.user.payload.jti);
    clearRefreshCookie(response, this.config);
    return { data: { loggedOut: true } };
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOkResponse({ type: UserResponseDto })
  me(@CurrentUser() user: UserDocument): { data: UserResponseDto } {
    return { data: UserResponseDto.fromDocument(user) };
  }

  @Get('google')
  @UseGuards(GoogleAuthGuard)
  // @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Bắt đầu Google OAuth với scope email và profile' })
  google(): void {}

  @Get('google/callback')
  @UseGuards(GoogleAuthGuard)
  @Redirect()
  @ApiOperation({
    summary: 'Google callback; đặt refresh cookie rồi redirect cố định',
  })
  async googleCallback(
    @CurrentUser() user: UserDocument,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ url: string; statusCode: number }> {
    const issued = await this.auth.login(user, this.metadata(request));
    setRefreshCookie(
      response,
      this.config,
      issued.refreshToken,
      issued.refreshMaxAge,
    );
    return {
      url: `${this.config.getOrThrow<string>('app.frontendUrl').replace(/\/$/, '')}/auth/callback`,
      statusCode: HttpStatus.FOUND,
    };
  }

  private metadata(request: Request): RequestMetadata {
    return {
      userAgent: request.get('user-agent') ?? null,
      ipAddress: request.ip ?? null,
    };
  }
}
