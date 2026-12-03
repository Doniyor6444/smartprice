import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { IpLimiter } from '../../common/auth/ip-limit';
import { parseInput } from '../../common/zod';
import { AdminService } from './admin.service';

const loginSchema = z.object({ email: z.string().email().max(254), password: z.string().min(1).max(200) });

@ApiTags('admin')
@Controller('admin/auth')
export class AdminAuthController {
  constructor(
    private readonly admin: AdminService,
    private readonly ipLimiter: IpLimiter,
  ) {}

  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Administrator sign-in with email and password; refresh and sign-out use /auth/refresh and /auth/logout' })
  async login(@Body() body: unknown, @Req() request: FastifyRequest) {
    const { email, password } = parseInput(loginSchema, body);
    return this.ipLimiter.attempt(request.ip, 'admin-login', () => this.admin.login(email, password));
  }
}
