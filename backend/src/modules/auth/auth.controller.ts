import { Body, Controller, Get, HttpCode, NotFoundException, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { AuthGuard } from '../../common/auth/auth.guard';
import { UserId } from '../../common/auth/current-user';
import { IpLimiter } from '../../common/auth/ip-limit';
import { AppError } from '../../common/errors';
import { Locale, t } from '../../common/i18n';
import { Lang } from '../../common/request-context';
import { parseInput } from '../../common/zod';
import { UserService } from '../user/user.service';
import { AuthService } from './auth.service';

const googleSchema = z.object({ idToken: z.string().min(1).max(8192) });
const refreshSchema = z.object({ refreshToken: z.string().min(1).max(512) });
const devLoginSchema = z.object({ email: z.string().email().max(254), name: z.string().min(1).max(120).optional(), key: z.string().min(1).max(256) });

const EXAMPLES: Record<Locale, string[]> = {
  uz: ['Uy sharoitida tort', 'Erkaklar futbolkasi', 'Somsa'],
  'uz-Cyrl': ['Уй шароитида торт', 'Эркаклар футболкаси', 'Сомса'],
  ru: ['Домашний торт', 'Мужская футболка', 'Самса'],
};

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly users: UserService,
    private readonly ipLimiter: IpLimiter,
  ) {}

  @Post('google')
  @HttpCode(200)
  @ApiOperation({ summary: 'Exchange a Google ID token for an access token and a refresh token' })
  async google(@Body() body: unknown, @Req() request: FastifyRequest) {
    const { idToken } = parseInput(googleSchema, body);
    return this.ipLimiter.attempt(request.ip, 'sign-in', () => this.auth.signInWithGoogle(idToken));
  }

  @Post('refresh')
  @HttpCode(200)
  @ApiOperation({ summary: 'Exchange a refresh token for a new pair; the old refresh token stops working' })
  async refresh(@Body() body: unknown) {
    return this.auth.refresh(parseInput(refreshSchema, body).refreshToken);
  }

  @Post('logout')
  @HttpCode(204)
  @ApiOperation({ summary: 'Sign out: the refresh token stops working' })
  async logout(@Body() body: unknown): Promise<void> {
    await this.auth.logout(parseInput(refreshSchema, body).refreshToken);
  }

  @Post('dev-login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Demo fallback, only when AUTH_DEV_LOGIN is on: sign a seller in without Google' })
  async devLogin(@Body() body: unknown, @Req() request: FastifyRequest) {
    if (!this.auth.devLoginEnabled) throw new NotFoundException();
    const input = parseInput(devLoginSchema, body);
    return this.ipLimiter.attempt(request.ip, 'sign-in', () => this.auth.devLogin(input.email, input.name, input.key));
  }

  @Get('me')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'The signed-in user, their organization and monopolist status, and the greeting for the start screen' })
  async me(@UserId() userId: string, @Lang() locale: Locale) {
    const user = await this.users.findById(userId);
    if (!user) throw AppError.notFound('USER_NOT_FOUND');
    return { user: await this.users.describe(user), greeting: t('GREETING', locale), examples: EXAMPLES[locale] };
  }
}
