import { Body, Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBody, ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Locale } from '../../common/i18n';
import { AuthGuard } from '../../common/auth/auth.guard';
import { UserId } from '../../common/auth/current-user';
import { OnboardedGuard } from '../../common/auth/onboarded.guard';
import { Roles, RolesGuard } from '../../common/auth/roles.guard';
import { Lang } from '../../common/request-context';
import { jsonSchemaOf, parseInput } from '../../common/zod';
import { CalculationService, toCalculationDto } from '../calculation/calculation.service';
import { toJobDto } from '../job/job.service';
import { MarketService } from '../market/market.service';
import { ProductService } from '../product/product.service';
import { priceCheckSchema, ReportService } from './report.service';

@ApiTags('report')
@ApiBearerAuth()
@UseGuards(AuthGuard, RolesGuard, OnboardedGuard)
@Roles('user')
@Controller('products/:id')
export class ReportController {
  constructor(
    private readonly products: ProductService,
    private readonly calculations: CalculationService,
    private readonly market: MarketService,
    private readonly reports: ReportService,
  ) {}

  @Get('calculation')
  @ApiOperation({ summary: 'Unit cost from confirmed costs' })
  async calculation(@UserId() userId: string, @Lang() locale: Locale, @Param('id') id: string) {
    const product = await this.products.getOwned(userId, id);
    return toCalculationDto(await this.calculations.forProduct(product), locale);
  }

  @Post('price-check')
  @HttpCode(200)
  @ApiOperation({ summary: 'Margin, profit and market position for a chosen price (no AI, safe to call from a slider)' })
  @ApiBody({ schema: jsonSchemaOf(priceCheckSchema) })
  async priceCheck(@UserId() userId: string, @Param('id') id: string, @Body() body: unknown) {
    const product = await this.products.getOwned(userId, id);
    return this.reports.priceCheck(product, parseInput(priceCheckSchema, body).price);
  }

  @Post('market/analyze')
  @HttpCode(202)
  @ApiOperation({ summary: 'Start market analysis; returns a job (already `done` when stored offers suffice)' })
  async analyze(@UserId() userId: string, @Lang() locale: Locale, @Param('id') id: string) {
    const product = await this.products.getOwned(userId, id);
    const job = toJobDto(await this.market.analyze(product), locale);
    return { jobId: job.id, status: job.status };
  }

  @Get('market')
  async marketView(@UserId() userId: string, @Lang() locale: Locale, @Param('id') id: string) {
    const product = await this.products.getOwned(userId, id);
    const calc = await this.calculations.forProduct(product);
    const snapshot = await this.market.snapshot(product, calc.unitCost);
    return this.market.view(snapshot, await this.reports.recommendedPrice(product, calc, snapshot), locale);
  }

  @Get('report')
  @ApiOperation({ summary: 'Everything the result screen needs in one response' })
  async report(@UserId() userId: string, @Lang() locale: Locale, @Param('id') id: string) {
    return this.reports.build(await this.products.getOwned(userId, id), locale);
  }
}
