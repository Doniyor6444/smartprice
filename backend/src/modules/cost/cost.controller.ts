import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBody, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SessionGuard, SessionId } from '../../common/request-context';
import { jsonSchemaOf, parseInput } from '../../common/zod';
import { ProductService } from '../product/product.service';
import { confirmCostsSchema, CostService, createCostSchema, skipCategorySchema, updateCostSchema } from './cost.service';

@ApiTags('cost')
@ApiHeader({ name: 'X-Session-Id', required: true })
@UseGuards(SessionGuard)
@Controller()
export class CostController {
  constructor(
    private readonly costs: CostService,
    private readonly products: ProductService,
  ) {}

  @Get('products/:id/costs')
  async list(@SessionId() sessionId: string, @Param('id') id: string) {
    await this.products.getOwned(sessionId, id);
    return this.costs.list(id);
  }

  @Post('products/:id/costs')
  @ApiBody({ schema: jsonSchemaOf(createCostSchema) })
  async create(@SessionId() sessionId: string, @Param('id') id: string, @Body() body: unknown) {
    await this.products.getOwned(sessionId, id);
    return this.costs.addConfirmed(id, parseInput(createCostSchema, body));
  }

  @Post('products/:id/costs/confirm')
  @HttpCode(200)
  @ApiOperation({ summary: 'Accept or reject AI-suggested costs (the checkbox step)' })
  @ApiBody({ schema: jsonSchemaOf(confirmCostsSchema) })
  async confirm(@SessionId() sessionId: string, @Param('id') id: string, @Body() body: unknown) {
    await this.products.getOwned(sessionId, id);
    return this.costs.confirm(id, parseInput(confirmCostsSchema, body));
  }

  @Post('products/:id/costs/skip')
  @HttpCode(200)
  @ApiOperation({ summary: 'Mark a cost category as not applicable to this business' })
  @ApiBody({ schema: jsonSchemaOf(skipCategorySchema) })
  async skip(@SessionId() sessionId: string, @Param('id') id: string, @Body() body: unknown) {
    await this.products.getOwned(sessionId, id);
    return this.costs.skipCategory(id, parseInput(skipCategorySchema, body).category);
  }

  @Patch('costs/:costId')
  @ApiBody({ schema: jsonSchemaOf(updateCostSchema) })
  update(@SessionId() sessionId: string, @Param('costId') costId: string, @Body() body: unknown) {
    return this.costs.update(sessionId, costId, parseInput(updateCostSchema, body));
  }

  @Delete('costs/:costId')
  @HttpCode(204)
  async remove(@SessionId() sessionId: string, @Param('costId') costId: string) {
    await this.costs.remove(sessionId, costId);
  }
}
