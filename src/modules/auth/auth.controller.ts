import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { type CookieOptions, type Request, type Response } from 'express';
import { AppConfigService } from '../../common/config/app-config.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { ApiErrorResponseDto } from '../../common/errors/api-error-response.dto';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { type RequestWithContext } from '../../common/middleware/request-id.middleware';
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
import {
  MfaCodeBodyDto,
  type MfaCodeBodyInput,
  mfaCodeBodySchema,
  MfaDisableDto,
  type MfaDisableInput,
  mfaDisableSchema,
  MfaEnableResponseDto,
  MfaSetupResponseDto,
  MfaVerifyChallengeDto,
  type MfaVerifyChallengeInput,
  mfaVerifyChallengeSchema,
} from './dto/mfa.dto';
import {
  ChangePasswordDto,
  type ChangePasswordInput,
  changePasswordSchema,
  ForgotPasswordDto,
  type ForgotPasswordInput,
  forgotPasswordSchema,
  OtpDispatchResponseDto,
  OtpRequestDto,
  type OtpRequestInput,
  otpRequestSchema,
  OtpVerifyDto,
  type OtpVerifyInput,
  otpVerifySchema,
  ResetPasswordDto,
  type ResetPasswordInput,
  resetPasswordSchema,
  VerifyCodeConfirmDto,
  type VerifyCodeConfirmInput,
  verifyCodeConfirmSchema,
} from './dto/otp-password.dto';
import { MfaService } from './mfa.service';
import { parseDurationToSeconds } from './utils/duration.util';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly mfaService: MfaService,
    private readonly config: AppConfigService,
  ) {}

  @Public()
  @Post('register')
  @RateLimit({ limit: 10, windowSeconds: 60, keyPrefix: 'auth:register' })
  @ApiOperation({ summary: 'Register a new B2C customer, B2B buyer, or seller account' })
  @ApiBody({ type: RegisterDto })
  @ApiResponse({ status: 201, type: AuthResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  @ApiResponse({ status: 429, type: ApiErrorResponseDto })
  async register(
    @Body(new ZodValidationPipe(registerSchema)) body: RegisterInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const result = await this.authService.register(body, this.extractContext(req));
    if (result.tokens) {
      this.setRefreshCookie(res, result.tokens.refresh_token);
    }
    return result;
  }

  @Public()
  @Post('login')
  @RateLimit({ limit: 15, windowSeconds: 60, keyPrefix: 'auth:login' })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate with email and password' })
  @ApiBody({ type: LoginDto })
  @ApiResponse({ status: 200, type: AuthResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 429, type: ApiErrorResponseDto })
  async login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const result = await this.authService.login(body, this.extractContext(req));
    if (result.tokens) {
      this.setRefreshCookie(res, result.tokens.refresh_token);
    }
    return result;
  }

  @Public()
  @Post('otp/request')
  @RateLimit({ limit: 10, windowSeconds: 60, keyPrefix: 'auth:otp:request' })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Request a 6-digit OTP via phone SMS or email (Google SMTP)' })
  @ApiBody({ type: OtpRequestDto })
  @ApiResponse({ status: 200, type: OtpDispatchResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  @ApiResponse({ status: 429, type: ApiErrorResponseDto })
  requestOtp(
    @Body(new ZodValidationPipe(otpRequestSchema)) body: OtpRequestInput,
    @Req() req: Request,
  ): Promise<OtpDispatchResponseDto> {
    return this.authService.requestOtp(body, this.extractContext(req));
  }

  @Public()
  @Post('otp/verify')
  @RateLimit({ limit: 15, windowSeconds: 60, keyPrefix: 'auth:otp:verify' })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Verify phone or email OTP to complete registration or passwordless login',
  })
  @ApiBody({ type: OtpVerifyDto })
  @ApiResponse({ status: 200, type: AuthResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 429, type: ApiErrorResponseDto })
  async verifyOtp(
    @Body(new ZodValidationPipe(otpVerifySchema)) body: OtpVerifyInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const result = await this.authService.verifyOtpAuth(body, this.extractContext(req));
    if (result.tokens) {
      this.setRefreshCookie(res, result.tokens.refresh_token);
    }
    return result;
  }

  @Post('verify-email/request')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Send an email verification OTP via Google SMTP' })
  @ApiResponse({ status: 200, type: OtpDispatchResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 429, type: ApiErrorResponseDto })
  requestEmailVerification(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ): Promise<OtpDispatchResponseDto> {
    return this.authService.requestEmailVerification(user.id, this.extractContext(req));
  }

  @Post('verify-email/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Confirm email address using 6-digit verification OTP' })
  @ApiBody({ type: VerifyCodeConfirmDto })
  @ApiResponse({ status: 200, type: LogoutResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  confirmEmailVerification(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(verifyCodeConfirmSchema)) body: VerifyCodeConfirmInput,
  ): Promise<LogoutResponseDto> {
    return this.authService.confirmEmailVerification(user.id, body.code);
  }

  @Post('verify-phone/request')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Send a phone verification OTP' })
  @ApiResponse({ status: 200, type: OtpDispatchResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 429, type: ApiErrorResponseDto })
  requestPhoneVerification(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ): Promise<OtpDispatchResponseDto> {
    return this.authService.requestPhoneVerification(user.id, this.extractContext(req));
  }

  @Post('verify-phone/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Confirm phone number using 6-digit verification OTP' })
  @ApiBody({ type: VerifyCodeConfirmDto })
  @ApiResponse({ status: 200, type: LogoutResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  confirmPhoneVerification(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(verifyCodeConfirmSchema)) body: VerifyCodeConfirmInput,
  ): Promise<LogoutResponseDto> {
    return this.authService.confirmPhoneVerification(user.id, body.code);
  }

  @Public()
  @Post('password/forgot')
  @RateLimit({ limit: 8, windowSeconds: 60, keyPrefix: 'auth:password:forgot' })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Request a password reset OTP email via Google SMTP' })
  @ApiBody({ type: ForgotPasswordDto })
  @ApiResponse({ status: 200, type: OtpDispatchResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 429, type: ApiErrorResponseDto })
  forgotPassword(
    @Body(new ZodValidationPipe(forgotPasswordSchema)) body: ForgotPasswordInput,
    @Req() req: Request,
  ): Promise<OtpDispatchResponseDto> {
    return this.authService.forgotPassword(body, this.extractContext(req));
  }

  @Public()
  @Post('password/reset')
  @RateLimit({ limit: 10, windowSeconds: 60, keyPrefix: 'auth:password:reset' })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reset password with OTP code and revoke all active sessions' })
  @ApiBody({ type: ResetPasswordDto })
  @ApiResponse({ status: 200, type: LogoutResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 429, type: ApiErrorResponseDto })
  async resetPassword(
    @Body(new ZodValidationPipe(resetPasswordSchema)) body: ResetPasswordInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LogoutResponseDto> {
    const result = await this.authService.resetPassword(body);
    this.clearRefreshCookie(res);
    return result;
  }

  @Post('password/change')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Change password for authenticated user and revoke other sessions' })
  @ApiBody({ type: ChangePasswordDto })
  @ApiResponse({ status: 200, type: LogoutResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(changePasswordSchema)) body: ChangePasswordInput,
  ): Promise<LogoutResponseDto> {
    return this.authService.changePassword(user.id, user.sessionId, body);
  }

  @Post('mfa/setup')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Initialize TOTP MFA setup and return secret + otpauth URI' })
  @ApiResponse({ status: 200, type: MfaSetupResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  setupMfa(@CurrentUser() user: AuthenticatedUser): Promise<MfaSetupResponseDto> {
    return this.mfaService.setupMfa(user.id);
  }

  @Post('mfa/enable')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Confirm TOTP code to enable MFA and generate backup codes' })
  @ApiBody({ type: MfaCodeBodyDto })
  @ApiResponse({ status: 200, type: MfaEnableResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  enableMfa(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(mfaCodeBodySchema)) body: MfaCodeBodyInput,
    @Req() req: Request,
  ): Promise<MfaEnableResponseDto> {
    return this.mfaService.enableMfa(user.id, body.code, this.extractContext(req));
  }

  @Post('mfa/disable')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Disable TOTP MFA using current TOTP/backup code and password' })
  @ApiBody({ type: MfaDisableDto })
  @ApiResponse({ status: 200, type: LogoutResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  disableMfa(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(mfaDisableSchema)) body: MfaDisableInput,
    @Req() req: Request,
  ): Promise<LogoutResponseDto> {
    return this.mfaService.disableMfa(user.id, body, this.extractContext(req));
  }

  @Public()
  @Post('mfa/verify')
  @RateLimit({ limit: 10, windowSeconds: 60, keyPrefix: 'auth:mfa:verify' })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Complete 2-step login using mfa_token and TOTP or backup code' })
  @ApiBody({ type: MfaVerifyChallengeDto })
  @ApiResponse({ status: 200, type: AuthResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 429, type: ApiErrorResponseDto })
  async verifyMfa(
    @Body(new ZodValidationPipe(mfaVerifyChallengeSchema)) body: MfaVerifyChallengeInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const result = await this.authService.verifyMfaLogin(
      body.mfa_token,
      body.code,
      this.extractContext(req),
    );
    if (result.tokens) {
      this.setRefreshCookie(res, result.tokens.refresh_token);
    }
    return result;
  }

  @Public()
  @Post('refresh')
  @RateLimit({ limit: 30, windowSeconds: 60, keyPrefix: 'auth:refresh' })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Rotate refresh token (from body or HttpOnly cookie) and issue a new token pair (with reuse detection)',
  })
  @ApiBody({ type: RefreshTokenDto, required: false })
  @ApiResponse({ status: 200, type: AuthResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 429, type: ApiErrorResponseDto })
  async refresh(
    @Body(new ZodValidationPipe(refreshTokenSchema)) body: RefreshTokenInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const rawRefreshToken = body.refresh_token ?? this.extractRefreshCookie(req);
    if (!rawRefreshToken) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Refresh token is required',
      });
    }

    try {
      const result = await this.authService.refresh(rawRefreshToken, this.extractContext(req));
      if (result.tokens) {
        this.setRefreshCookie(res, result.tokens.refresh_token);
      }
      return result;
    } catch (error) {
      if (error instanceof AppException && error.getStatus() === Number(HttpStatus.UNAUTHORIZED)) {
        this.clearRefreshCookie(res);
      }
      throw error;
    }
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Revoke current session or specified refresh token' })
  @ApiBody({ type: LogoutDto, required: false })
  @ApiResponse({ status: 200, type: LogoutResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  async logout(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(logoutSchema)) body: LogoutInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LogoutResponseDto> {
    const cookieToken = this.extractRefreshCookie(req);
    const result = await this.authService.logout(
      user.id,
      user.sessionId,
      body.refresh_token,
      cookieToken,
    );
    this.clearRefreshCookie(res);
    return result;
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Revoke all active sessions for the authenticated user' })
  @ApiResponse({ status: 200, type: LogoutResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  async logoutAll(
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LogoutResponseDto> {
    const result = await this.authService.logoutAll(user.id);
    this.clearRefreshCookie(res);
    return result;
  }

  @Get('sessions')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'List active sessions for the authenticated user' })
  @ApiResponse({ status: 200, type: [SessionSummaryDto] })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  listSessions(@CurrentUser() user: AuthenticatedUser): Promise<SessionSummaryDto[]> {
    return this.authService.listSessions(user.id, user.sessionId);
  }

  @Delete('sessions/:id')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Revoke a specific active session by ID' })
  @ApiResponse({ status: 200, type: LogoutResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  async revokeSession(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LogoutResponseDto> {
    const { response, revokedCurrent } = await this.authService.revokeSession(
      user.id,
      id,
      user.sessionId,
    );
    if (revokedCurrent) {
      this.clearRefreshCookie(res);
    }
    return response;
  }

  private extractContext(req: Request): RequestClientContext {
    const forwarded = req.headers['x-forwarded-for'];
    const ipAddress =
      typeof forwarded === 'string'
        ? forwarded.split(',')[0].trim()
        : (req.ip ?? req.socket.remoteAddress ?? null);
    const userAgentHeader = req.headers['user-agent'];
    const userAgent = typeof userAgentHeader === 'string' ? userAgentHeader : null;
    const requestId = (req as RequestWithContext).requestId ?? null;

    return { ipAddress, userAgent, requestId };
  }

  private extractRefreshCookie(req: Request): string | undefined {
    const cookies = req.cookies as Record<string, unknown> | undefined;
    const raw = cookies?.[this.config.cookieRefreshName];
    return typeof raw === 'string' && raw.trim().length > 0 ? raw.trim() : undefined;
  }

  private buildRefreshCookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      secure: this.config.cookieSecure,
      sameSite: this.config.cookieSameSite,
      path: this.config.cookiePath,
      ...(this.config.cookieDomain ? { domain: this.config.cookieDomain } : {}),
    };
  }

  private setRefreshCookie(res: Response, refreshToken: string): void {
    const maxAgeMs = parseDurationToSeconds(this.config.jwtRefreshExpiresIn) * 1000;
    res.cookie(this.config.cookieRefreshName, refreshToken, {
      ...this.buildRefreshCookieOptions(),
      maxAge: maxAgeMs,
    });
  }

  private clearRefreshCookie(res: Response): void {
    res.clearCookie(this.config.cookieRefreshName, this.buildRefreshCookieOptions());
  }
}
