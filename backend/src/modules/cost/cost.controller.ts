import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBody, ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../../common/auth/auth.guard';
import { UserId } from '../../common/auth/current-user';
import { OnboardedGuard } from '../../common/auth/onboarded.guard';
import { Roles, RolesGuard } from '../../common/auth/roles.guard';
import { jsonSchemaOf, parseInput } from '../../common/zod';
import { ProductService } from '../product/product.service';
import { confirmCostsSchema, CostService, createCostSchema, skipCategorySchema, updateCostSchema } from './cost.service';

@ApiTags('cost')
@ApiBearerAuth()
@UseGuards(AuthGuard, RolesGuard, OnboardedGuard)
@Roles('user')
@Controller()
export class CostController {
  constructor(
    private readonly costs: CostService,
    private readonly products: ProductService,
  ) {}

  @Get('products/:id/costs')
  async list(@UserId() userId: string, @Param('id') id: string) {
    await this.products.getOwned(userId, id);
    return this.costs.list(id);
  }

  @Post('products/:id/costs')
  @ApiBody({ schema: jsonSchemaOf(createCostSchema) })
  async create(@UserId() userId: string, @Param('id') id: string, @Body() body: unknown) {
    await this.products.getOwned(userId, id);
    return this.costs.addConfirmed(id, parseInput(createCostSchema, body));
  }

  @Post('products/:id/costs/confirm')
  @HttpCode(200)
  @ApiOperation({ summary: 'Accept or reject AI-suggested costs (the checkbox step)' })
  @ApiBody({ schema: jsonSchemaOf(confirmCostsSchema) })
  async confirm(@UserId() userId: string, @Param('id') id: string, @Body() body: unknown) {
    await this.products.getOwned(userId, id);
    return this.costs.confirm(id, parseInput(confirmCostsSchema, body));
  }

  @Post('products/:id/costs/skip')
  @HttpCode(200)
  @ApiOperation({ summary: 'Mark a cost category as not applicable to this business' })
  @ApiBody({ schema: jsonSchemaOf(skipCategorySchema) })
  async skip(@UserId() userId: string, @Param('id') id: string, @Body() body: unknown) {
    await this.products.getOwned(userId, id);
    return this.costs.skipCategory(id, parseInput(skipCategorySchema, body).category);
  }

  @Patch('costs/:costId')
  @ApiBody({ schema: jsonSchemaOf(updateCostSchema) })
  update(@UserId() userId: string, @Param('costId') costId: string, @Body() body: unknown) {
    return this.costs.update(userId, costId, parseInput(updateCostSchema, body));
  }

  @Delete('costs/:costId')
  @HttpCode(204)
  async remove(@UserId() userId: string, @Param('costId') costId: string) {
    await this.costs.remove(userId, costId);
  }
}
