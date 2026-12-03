import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { type Request } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { ApiErrorResponseDto } from '../../common/errors/api-error-response.dto';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { AuthService, type RequestClientContext } from './auth.service';
import {
  AuthResponseDto,
  LoginDto,
  type LoginInput,
  loginSchema,
  LogoutDto,
  type LogoutInput,
  LogoutResponseDto,
  logoutSchema,
  RefreshTokenDto,
  type RefreshTokenInput,
  refreshTokenSchema,
  RegisterDto,
  type RegisterInput,
  registerSchema,
  SessionSummaryDto,
} from './dto/auth.dto';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('register')
  @ApiOperation({ summary: 'Register a new B2C customer or B2B buyer account' })
  @ApiBody({ type: RegisterDto })
  @ApiResponse({ status: 201, type: AuthResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  register(
    @Body(new ZodValidationPipe(registerSchema)) body: RegisterInput,
    @Req() req: Request,
  ): Promise<AuthResponseDto> {
    return this.authService.register(body, this.extractContext(req));
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate with email and password' })
  @ApiBody({ type: LoginDto })
  @ApiResponse({ status: 200, type: AuthResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginInput,
    @Req() req: Request,
  ): Promise<AuthResponseDto> {
    return this.authService.login(body, this.extractContext(req));
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Rotate refresh token and issue a new token pair (with reuse detection)',
  })
  @ApiBody({ type: RefreshTokenDto })
  @ApiResponse({ status: 200, type: AuthResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  refresh(
    @Body(new ZodValidationPipe(refreshTokenSchema)) body: RefreshTokenInput,
    @Req() req: Request,
  ): Promise<AuthResponseDto> {
    return this.authService.refresh(body.refresh_token, this.extractContext(req));
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Revoke current session or specified refresh token' })
  @ApiBody({ type: LogoutDto, required: false })
  @ApiResponse({ status: 200, type: LogoutResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  logout(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(logoutSchema)) body: LogoutInput,
  ): Promise<LogoutResponseDto> {
    return this.authService.logout(user.id, user.sessionId, body.refresh_token);
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Revoke all active sessions for the authenticated user' })
  @ApiResponse({ status: 200, type: LogoutResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  logoutAll(@CurrentUser() user: AuthenticatedUser): Promise<LogoutResponseDto> {
    return this.authService.logoutAll(user.id);
  }

  @Get('sessions')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'List active sessions for the authenticated user' })
  @ApiResponse({ status: 200, type: [SessionSummaryDto] })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  listSessions(@CurrentUser() user: AuthenticatedUser): Promise<SessionSummaryDto[]> {
    return this.authService.listSessions(user.id, user.sessionId);
  }

  private extractContext(req: Request): RequestClientContext {
    const forwarded = req.headers['x-forwarded-for'];
    const ipAddress =
      typeof forwarded === 'string'
        ? forwarded.split(',')[0].trim()
        : (req.ip ?? req.socket.remoteAddress ?? null);
    const userAgentHeader = req.headers['user-agent'];
    const userAgent = typeof userAgentHeader === 'string' ? userAgentHeader : null;

    return { ipAddress, userAgent };
  }
}
