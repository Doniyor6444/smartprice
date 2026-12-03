import { Body, Controller, Get, Logger, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AuthGuard } from '../../common/auth/auth.guard';
import { UserId } from '../../common/auth/current-user';
import { OnboardedGuard } from '../../common/auth/onboarded.guard';
import { Roles, RolesGuard } from '../../common/auth/roles.guard';
import { Locale, t } from '../../common/i18n';
import { Lang } from '../../common/request-context';
import { openSse } from '../../common/sse';
import { jsonSchemaOf, parseInput } from '../../common/zod';
import { introChatSchema, IntroService } from './intro.service';

@ApiTags('intro')
@ApiBearerAuth()
@UseGuards(AuthGuard, RolesGuard, OnboardedGuard)
@Roles('user')
@Controller('me/intro')
export class IntroController {
  private readonly logger = new Logger(IntroController.name);

  constructor(private readonly intro: IntroService) {}

  @Get()
  @ApiOperation({ summary: 'The opening conversation so far: what is known about the business, the open question, the messages. Opens it with a greeting when new' })
  view(@UserId() userId: string, @Lang() locale: Locale) {
    return this.intro.view(userId, locale);
  }

  @Post('chat')
  @ApiOperation({ summary: 'Answer the open question; the reply is a server-sent-event stream', description: 'Events: token, profile, question, activity, product, done, error. See FRONTEND_API.md.' })
  @ApiBody({ schema: jsonSchemaOf(introChatSchema) })
  async chat(@UserId() userId: string, @Lang() locale: Locale, @Body() body: unknown, @Req() request: FastifyRequest, @Res() reply: FastifyReply): Promise<void> {
    const { message } = parseInput(introChatSchema, body);
    const sse = openSse(request, reply);
    try {
      await this.intro.handle(userId, message, locale, (event, data) => sse.send(event, data));
    } catch (error) {
      this.logger.error(`intro turn failed for ${userId}: ${(error as Error).message}`, (error as Error).stack);
      sse.send('error', { code: 'INTERNAL_ERROR', message: t('INTERNAL_ERROR', locale) });
    } finally {
      sse.end();
    }
  }

  @Post('restart')
  @ApiOperation({ summary: 'Forget the opening conversation and start it again (products already created stay)' })
  restart(@UserId() userId: string, @Lang() locale: Locale) {
    return this.intro.restart(userId, locale);
  }
}
