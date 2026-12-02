import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../../common/auth/auth.guard';
import type { Locale } from '../../common/i18n';
import { Lang } from '../../common/request-context';
import { parseInput } from '../../common/zod';
import { MonitoringService, monthsQuerySchema, productQuerySchema } from './monitoring.service';

/** The market as every signed-in seller may see it: prices by month, never who charges them. */
@ApiTags('monitoring')
@ApiBearerAuth()
@Controller('monitoring')
@UseGuards(AuthGuard)
export class MonitoringController {
  constructor(private readonly monitoring: MonitoringService) {}

  @Get('categories')
  @ApiOperation({ summary: 'Categories of monitored goods and services with the number of products in each' })
  categories(@Lang() locale: Locale) {
    return this.monitoring.categories(locale);
  }

  @Get('products')
  @ApiOperation({ summary: 'Monitored products with the latest month\'s prices. Filters: q, category, priceBasis; page, pageSize (max 100)' })
  products(@Lang() locale: Locale, @Query() query: unknown) {
    return this.monitoring.products(parseInput(productQuerySchema, query), locale);
  }

  @Get('products/:id')
  @ApiOperation({ summary: 'One product month by month: lowest, median and highest price, official price. months = 1..24, default 4' })
  product(@Lang() locale: Locale, @Param('id') id: string, @Query() query: unknown) {
    return this.monitoring.product(id, parseInput(monthsQuerySchema, query).months, locale);
  }
}
