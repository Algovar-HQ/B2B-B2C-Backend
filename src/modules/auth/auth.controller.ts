import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { type Request, type Response } from 'express';
import { AppConfigService } from '../../common/config/app-config.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { ApiErrorResponseDto } from '../../common/errors/api-error-response.dto';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import {
  extractRequestClientContext,
  type RequestClientContext,
  setCookieFromDescriptor,
} from '../../common/http/request-context.util';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { UserProfileDto } from '../users/dto/user.dto';
import { AuthService } from './auth.service';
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
  RegisterPendingResponseDto,
  registerSchema,
  ResendRegistrationDto,
  type ResendRegistrationInput,
  resendRegistrationSchema,
  SessionSummaryDto,
  VerifyRegistrationDto,
  type VerifyRegistrationInput,
  verifyRegistrationSchema,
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
  ConfirmEmailChangeDto,
  type ConfirmEmailChangeInput,
  confirmEmailChangeSchema,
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
  RequestEmailChangeDto,
  type RequestEmailChangeInput,
  requestEmailChangeSchema,
  ResetPasswordDto,
  type ResetPasswordInput,
  resetPasswordSchema,
  VerifyCodeConfirmDto,
  type VerifyCodeConfirmInput,
  verifyCodeConfirmSchema,
} from './dto/otp-password.dto';
import {
  type GoogleOAuthCallbackQuery,
  googleOAuthCallbackQuerySchema,
  GoogleOAuthLinkDto,
  type GoogleOAuthLinkInput,
  googleOAuthLinkSchema,
  GoogleOAuthLoginDto,
  type GoogleOAuthLoginInput,
  googleOAuthLoginSchema,
  type GoogleOAuthStartQuery,
  googleOAuthStartQuerySchema,
  OAuthAuthorizeUrlResponseDto,
  OAuthExchangeDto,
  type OAuthExchangeInput,
  oauthExchangeSchema,
  OAuthProvidersResponseDto,
} from './dto/oauth.dto';
import { MfaService } from './mfa.service';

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
  @ApiOperation({
    summary: 'Initiate B2C customer, B2B buyer, or seller registration and send 6-digit email OTP',
  })
  @ApiBody({ type: RegisterDto })
  @ApiResponse({ status: 201, type: RegisterPendingResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  @ApiResponse({ status: 429, type: ApiErrorResponseDto })
  @ApiResponse({ status: 503, type: ApiErrorResponseDto })
  async register(
    @Body(new ZodValidationPipe(registerSchema)) body: RegisterInput,
  ): Promise<RegisterPendingResponseDto> {
    return this.authService.register(body);
  }

  @Public()
  @Post('register/verify')
  @RateLimit({ limit: 15, windowSeconds: 60, keyPrefix: 'auth:register:verify' })
  @ApiOperation({
    summary: 'Verify 6-digit email OTP to create the account and issue access/refresh tokens',
  })
  @ApiBody({ type: VerifyRegistrationDto })
  @ApiResponse({ status: 201, type: AuthResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  @ApiResponse({ status: 429, type: ApiErrorResponseDto })
  @ApiResponse({ status: 503, type: ApiErrorResponseDto })
  async verifyRegistration(
    @Body(new ZodValidationPipe(verifyRegistrationSchema)) body: VerifyRegistrationInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const result = await this.authService.verifyRegistration(body, this.extractContext(req));
    if (result.tokens) {
      this.setRefreshCookie(res, result.tokens.refresh_token);
    }
    return result;
  }

  @Public()
  @Post('register/resend')
  @HttpCode(HttpStatus.OK)
  @RateLimit({ limit: 5, windowSeconds: 60, keyPrefix: 'auth:register:resend' })
  @ApiOperation({ summary: 'Resend the 6-digit registration verification OTP for a pending email' })
  @ApiBody({ type: ResendRegistrationDto })
  @ApiResponse({ status: 200, type: RegisterPendingResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 429, type: ApiErrorResponseDto })
  @ApiResponse({ status: 503, type: ApiErrorResponseDto })
  async resendRegistration(
    @Body(new ZodValidationPipe(resendRegistrationSchema)) body: ResendRegistrationInput,
  ): Promise<RegisterPendingResponseDto> {
    return this.authService.resendRegistrationOtp(body);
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
  @RateLimit({ limit: 5, windowSeconds: 60, keyPrefix: 'auth:verify_email:request' })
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
  @RateLimit({ limit: 10, windowSeconds: 60, keyPrefix: 'auth:verify_email:confirm' })
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Confirm email address using 6-digit verification OTP' })
  @ApiBody({ type: VerifyCodeConfirmDto })
  @ApiResponse({ status: 200, type: LogoutResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 429, type: ApiErrorResponseDto })
  confirmEmailVerification(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(verifyCodeConfirmSchema)) body: VerifyCodeConfirmInput,
  ): Promise<LogoutResponseDto> {
    return this.authService.confirmEmailVerification(user.id, body.code);
  }

  @Post('email/change/request')
  @RateLimit({ limit: 5, windowSeconds: 60, keyPrefix: 'auth:email_change:request' })
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Send a 6-digit OTP to confirm changing the authenticated user email' })
  @ApiBody({ type: RequestEmailChangeDto })
  @ApiResponse({ status: 200, type: OtpDispatchResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  @ApiResponse({ status: 429, type: ApiErrorResponseDto })
  requestEmailChange(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(requestEmailChangeSchema)) body: RequestEmailChangeInput,
  ): Promise<OtpDispatchResponseDto> {
    return this.authService.requestEmailChange(user.id, body);
  }

  @Post('email/change/confirm')
  @RateLimit({ limit: 10, windowSeconds: 60, keyPrefix: 'auth:email_change:confirm' })
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Verify 6-digit OTP to finalize changing authenticated user email' })
  @ApiBody({ type: ConfirmEmailChangeDto })
  @ApiResponse({ status: 200, type: UserProfileDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  @ApiResponse({ status: 429, type: ApiErrorResponseDto })
  confirmEmailChange(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(confirmEmailChangeSchema)) body: ConfirmEmailChangeInput,
    @Req() req: Request,
  ): Promise<UserProfileDto> {
    return this.authService.confirmEmailChange(user.id, body, this.extractContext(req));
  }

  @Post('verify-phone/request')
  @RateLimit({ limit: 5, windowSeconds: 60, keyPrefix: 'auth:verify_phone:request' })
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
  @RateLimit({ limit: 10, windowSeconds: 60, keyPrefix: 'auth:verify_phone:confirm' })
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Confirm phone number using 6-digit verification OTP' })
  @ApiBody({ type: VerifyCodeConfirmDto })
  @ApiResponse({ status: 200, type: LogoutResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 429, type: ApiErrorResponseDto })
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
  @RateLimit({ limit: 10, windowSeconds: 60, keyPrefix: 'auth:password:change' })
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Change password for authenticated user and revoke other sessions' })
  @ApiBody({ type: ChangePasswordDto })
  @ApiResponse({ status: 200, type: LogoutResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 429, type: ApiErrorResponseDto })
  changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(changePasswordSchema)) body: ChangePasswordInput,
  ): Promise<LogoutResponseDto> {
    return this.authService.changePassword(user.id, user.sessionId, body);
  }

  @Post('mfa/setup')
  @RateLimit({ limit: 10, windowSeconds: 60, keyPrefix: 'auth:mfa:setup' })
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Initialize TOTP MFA setup and return secret + otpauth URI' })
  @ApiResponse({ status: 200, type: MfaSetupResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 429, type: ApiErrorResponseDto })
  setupMfa(@CurrentUser() user: AuthenticatedUser): Promise<MfaSetupResponseDto> {
    return this.mfaService.setupMfa(user.id);
  }

  @Post('mfa/enable')
  @RateLimit({ limit: 10, windowSeconds: 60, keyPrefix: 'auth:mfa:enable' })
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Confirm TOTP code to enable MFA and generate backup codes' })
  @ApiBody({ type: MfaCodeBodyDto })
  @ApiResponse({ status: 200, type: MfaEnableResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 429, type: ApiErrorResponseDto })
  enableMfa(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(mfaCodeBodySchema)) body: MfaCodeBodyInput,
    @Req() req: Request,
  ): Promise<MfaEnableResponseDto> {
    return this.mfaService.enableMfa(user.id, body.code, this.extractContext(req));
  }

  @Post('mfa/disable')
  @RateLimit({ limit: 10, windowSeconds: 60, keyPrefix: 'auth:mfa:disable' })
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Disable TOTP MFA using current TOTP/backup code and password' })
  @ApiBody({ type: MfaDisableDto })
  @ApiResponse({ status: 200, type: LogoutResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 429, type: ApiErrorResponseDto })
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
  @Get('oauth/google')
  @RateLimit({ limit: 20, windowSeconds: 60, keyPrefix: 'auth:oauth:google:start' })
  @ApiOperation({
    summary:
      'Initiate Google OAuth 2.0 + PKCE login/registration (redirects to Google by default or returns JSON URL)',
  })
  @ApiQuery({ name: 'account_type', required: false, enum: ['customer', 'b2b_buyer', 'seller'] })
  @ApiQuery({ name: 'locale', required: false, enum: ['en', 'bn'] })
  @ApiQuery({ name: 'referral_code', required: false, type: String })
  @ApiQuery({ name: 'marketing_opt_in', required: false, type: Boolean })
  @ApiQuery({ name: 'response_mode', required: false, enum: ['redirect', 'json'] })
  @ApiResponse({ status: 200, type: OAuthAuthorizeUrlResponseDto })
  @ApiResponse({ status: 302, description: 'Redirect to Google OAuth consent screen' })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 429, type: ApiErrorResponseDto })
  @ApiResponse({ status: 503, type: ApiErrorResponseDto })
  async startGoogleOAuth(
    @Query(new ZodValidationPipe(googleOAuthStartQuerySchema)) query: GoogleOAuthStartQuery,
    @Res({ passthrough: true }) res: Response,
  ): Promise<OAuthAuthorizeUrlResponseDto | undefined> {
    const result = await this.authService.startGoogleOAuth(query);
    if (query.response_mode === 'json') {
      return result;
    }
    res.redirect(result.authorization_url);
    return undefined;
  }

  @Public()
  @Get('oauth/google/callback')
  @RateLimit({ limit: 20, windowSeconds: 60, keyPrefix: 'auth:oauth:google:callback' })
  @ApiOperation({
    summary:
      'Handle Google OAuth 2.0 callback (redirects browser with one-time exchange code or returns AuthResponseDto in JSON mode)',
  })
  @ApiQuery({ name: 'code', required: false, type: String })
  @ApiQuery({ name: 'state', required: false, type: String })
  @ApiQuery({ name: 'error', required: false, type: String })
  @ApiQuery({ name: 'error_description', required: false, type: String })
  @ApiResponse({ status: 200, type: AuthResponseDto })
  @ApiResponse({ status: 302, description: 'Redirect to frontend callback with one-time code' })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 429, type: ApiErrorResponseDto })
  async googleOAuthCallback(
    @Query(new ZodValidationPipe(googleOAuthCallbackQuerySchema)) query: GoogleOAuthCallbackQuery,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto | undefined> {
    const outcome = await this.authService.handleGoogleOAuthCallback(
      query,
      this.extractContext(req),
    );
    if (outcome.responseMode === 'redirect') {
      res.redirect(outcome.redirectUrl);
      return undefined;
    }
    if (outcome.authResponse.tokens) {
      this.setRefreshCookie(res, outcome.authResponse.tokens.refresh_token);
    }
    return outcome.authResponse;
  }

  @Public()
  @Post('oauth/exchange')
  @RateLimit({ limit: 20, windowSeconds: 60, keyPrefix: 'auth:oauth:exchange' })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Exchange the one-time opaque OAuth redirect code for JWT tokens and HttpOnly refresh cookie',
  })
  @ApiBody({ type: OAuthExchangeDto })
  @ApiResponse({ status: 200, type: AuthResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 429, type: ApiErrorResponseDto })
  async exchangeOAuthCode(
    @Body(new ZodValidationPipe(oauthExchangeSchema)) body: OAuthExchangeInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const result = await this.authService.exchangeOAuthCode(body.code, this.extractContext(req));
    if (result.tokens) {
      this.setRefreshCookie(res, result.tokens.refresh_token);
    }
    return result;
  }

  @Public()
  @Post('oauth/google')
  @RateLimit({ limit: 20, windowSeconds: 60, keyPrefix: 'auth:oauth:google:login' })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Authenticate or register directly with a Google OIDC id_token or authorization code (SPA/Mobile)',
  })
  @ApiBody({ type: GoogleOAuthLoginDto })
  @ApiResponse({ status: 200, type: AuthResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  @ApiResponse({ status: 429, type: ApiErrorResponseDto })
  @ApiResponse({ status: 503, type: ApiErrorResponseDto })
  async loginWithGoogle(
    @Body(new ZodValidationPipe(googleOAuthLoginSchema)) body: GoogleOAuthLoginInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const result = await this.authService.loginWithGoogle(body, this.extractContext(req));
    if (result.tokens) {
      this.setRefreshCookie(res, result.tokens.refresh_token);
    }
    return result;
  }

  @Get('oauth/providers')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'List linked OAuth providers and password status for the current user' })
  @ApiResponse({ status: 200, type: OAuthProvidersResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  listOAuthProviders(@CurrentUser() user: AuthenticatedUser): Promise<OAuthProvidersResponseDto> {
    return this.authService.listOAuthProviders(user.id);
  }

  @Post('oauth/google/link')
  @RateLimit({ limit: 10, windowSeconds: 60, keyPrefix: 'auth:oauth:google:link' })
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({
    summary: 'Link a Google account (via id_token or authorization code) to the authenticated user',
  })
  @ApiBody({ type: GoogleOAuthLinkDto })
  @ApiResponse({ status: 200, type: OAuthProvidersResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  @ApiResponse({ status: 429, type: ApiErrorResponseDto })
  @ApiResponse({ status: 503, type: ApiErrorResponseDto })
  linkGoogleAccount(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(googleOAuthLinkSchema)) body: GoogleOAuthLinkInput,
    @Req() req: Request,
  ): Promise<OAuthProvidersResponseDto> {
    return this.authService.linkGoogleAccount(user.id, body, this.extractContext(req));
  }

  @Delete('oauth/google')
  @RateLimit({ limit: 10, windowSeconds: 60, keyPrefix: 'auth:oauth:google:unlink' })
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Unlink Google OAuth from the authenticated user account' })
  @ApiResponse({ status: 200, type: LogoutResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  @ApiResponse({ status: 429, type: ApiErrorResponseDto })
  unlinkGoogleAccount(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ): Promise<LogoutResponseDto> {
    return this.authService.unlinkGoogleAccount(user.id, this.extractContext(req));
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
    return extractRequestClientContext(req);
  }

  private extractRefreshCookie(req: Request): string | undefined {
    const cookies = req.cookies as Record<string, unknown> | undefined;
    const raw = cookies?.[this.config.cookieRefreshName];
    return typeof raw === 'string' && raw.trim().length > 0 ? raw.trim() : undefined;
  }

  private setRefreshCookie(res: Response, refreshToken: string): void {
    setCookieFromDescriptor(res, this.authService.getRefreshCookieDescriptor(), refreshToken);
  }

  private clearRefreshCookie(res: Response): void {
    const descriptor = this.authService.getRefreshCookieDescriptor();
    res.clearCookie(descriptor.name, descriptor.options);
  }
}
