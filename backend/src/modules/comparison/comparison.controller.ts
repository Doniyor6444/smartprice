import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../../common/auth/auth.guard';
import { UserId } from '../../common/auth/current-user';
import { OnboardedGuard } from '../../common/auth/onboarded.guard';
import { Roles, RolesGuard } from '../../common/auth/roles.guard';
import type { Locale } from '../../common/i18n';
import { Lang } from '../../common/request-context';
import { jsonSchemaOf, parseInput } from '../../common/zod';
import { monthsQuerySchema } from '../monitoring/monitoring.service';
import { ProductService } from '../product/product.service';
import { benchmarkSchema, comparisonCheckSchema, ComparisonService } from './comparison.service';

@ApiTags('comparison')
@ApiBearerAuth()
@UseGuards(AuthGuard, RolesGuard, OnboardedGuard)
@Roles('user')
@Controller('products/:id')
export class ComparisonController {
  constructor(
    private readonly products: ProductService,
    private readonly comparisons: ComparisonService,
  ) {}

  @Get('comparison')
  @ApiOperation({ summary: 'The product next to the market and the official price month by month, a table of prices, a profit curve, a recommendation and the legal check' })
  @ApiQuery({ name: 'months', required: false, description: '1..24, default 4' })
  async comparison(@UserId() userId: string, @Lang() locale: Locale, @Param('id') id: string, @Query() query: unknown) {
    const product = await this.products.getOwned(userId, id);
    return this.comparisons.build(product, userId, parseInput(monthsQuerySchema, query).months, locale);
  }

  @Post('comparison/check')
  @HttpCode(200)
  @ApiOperation({ summary: 'Margin, distance from the market and the official price, and the legal check for one price (no AI; safe to call from a slider)' })
  @ApiBody({ schema: jsonSchemaOf(comparisonCheckSchema) })
  async check(@UserId() userId: string, @Lang() locale: Locale, @Param('id') id: string, @Body() body: unknown) {
    const product = await this.products.getOwned(userId, id);
    return this.comparisons.check(product, userId, parseInput(comparisonCheckSchema, body).price, locale);
  }

  @Put('benchmark')
  @ApiOperation({ summary: 'Choose the monitored product to compare with (null = none)' })
  @ApiBody({ schema: jsonSchemaOf(benchmarkSchema) })
  async choose(@UserId() userId: string, @Lang() locale: Locale, @Param('id') id: string, @Body() body: unknown) {
    const product = await this.products.getOwned(userId, id);
    const updated = await this.comparisons.choose(product, parseInput(benchmarkSchema, body).monitoredProductId);
    return this.comparisons.build(updated, userId, 4, locale);
  }

  @Delete('benchmark')
  @ApiOperation({ summary: 'Go back to matching the benchmark by the product name' })
  async reset(@UserId() userId: string, @Lang() locale: Locale, @Param('id') id: string) {
    const product = await this.products.getOwned(userId, id);
    return this.comparisons.build(await this.comparisons.reset(product), userId, 4, locale);
  }
}
