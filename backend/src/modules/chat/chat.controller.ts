import { Body, Controller, Get, Param, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBody, ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { Locale, t } from '../../common/i18n';
import { AuthGuard } from '../../common/auth/auth.guard';
import { UserId } from '../../common/auth/current-user';
import { OnboardedGuard } from '../../common/auth/onboarded.guard';
import { Roles, RolesGuard } from '../../common/auth/roles.guard';
import { Lang } from '../../common/request-context';
import { openSse } from '../../common/sse';
import { jsonSchemaOf, parseInput } from '../../common/zod';
import { ProductService } from '../product/product.service';
import { chatSchema, ChatService } from './chat.service';

@ApiTags('chat')
@ApiBearerAuth()
@UseGuards(AuthGuard, RolesGuard, OnboardedGuard)
@Roles('user')
@Controller('products/:id')
export class ChatController {
  constructor(
    private readonly chat: ChatService,
    private readonly products: ProductService,
  ) {}

  @Post('chat')
  @ApiOperation({
    summary: 'Send a message; the answer is a server-sent-event stream',
    description: 'Events: token, reset, activity, cost_added, suggestions, product_updated, stage, market_started, done, error. See FRONTEND_API.md.',
  })
  @ApiBody({ schema: jsonSchemaOf(chatSchema) })
  async send(
    @UserId() userId: string,
    @Lang() locale: Locale,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    // Validation and ownership errors are returned as ordinary JSON before the stream opens.
    const input = parseInput(chatSchema, body);
    const product = await this.products.getOwned(userId, id);

    const sse = openSse(request, reply);
    try {
      await this.chat.handle(product, input, locale, (event, data) => sse.send(event, data));
    } catch {
      sse.send('error', { code: 'INTERNAL_ERROR', message: t('INTERNAL_ERROR', locale) });
    } finally {
      sse.end();
    }
  }

  @Get('messages')
  async messages(@UserId() userId: string, @Param('id') id: string) {
    await this.products.getOwned(userId, id);
    return this.chat.history(id);
  }
}
