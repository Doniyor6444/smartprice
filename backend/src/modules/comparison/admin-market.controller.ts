import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../../common/auth/auth.guard';
import { Roles, RolesGuard } from '../../common/auth/roles.guard';
import type { Locale } from '../../common/i18n';
import { Lang } from '../../common/request-context';
import { parseInput } from '../../common/zod';
import { MonitoringService, monthsQuerySchema, productQuerySchema } from '../monitoring/monitoring.service';
import { ComparisonService } from './comparison.service';

/** The ordinary sellers as the administrator sees them: figures and diagrams, never a name. */
@ApiTags('admin: market')
@ApiBearerAuth()
@UseGuards(AuthGuard, RolesGuard)
@Roles('admin')
@Controller('admin/market')
export class AdminMarketController {
  constructor(
    private readonly monitoring: MonitoringService,
    private readonly comparisons: ComparisonService,
  ) {}

  @Get('overview')
  @ApiOperation({ summary: 'Unnamed sellers: price index by category, biggest movers, sellers by region, and what real sellers entered on the platform' })
  @ApiQuery({ name: 'months', required: false, description: '1..24, default 4' })
  async overview(@Lang() locale: Locale, @Query() query: unknown) {
    const { months } = parseInput(monthsQuerySchema, query);
    const [market, platform] = await Promise.all([this.monitoring.overview(months, locale), this.comparisons.platform(locale)]);
    return { ...market, platform };
  }

  @Get('products')
  @ApiOperation({ summary: 'The monitored catalogue with the average unit cost of each product and the markup over it. Filters: q, category, priceBasis; page, pageSize' })
  products(@Lang() locale: Locale, @Query() query: unknown) {
    return this.monitoring.adminProducts(parseInput(productQuerySchema, query), locale);
  }

  @Get('products/:id')
  @ApiOperation({ summary: 'One product month by month with the average unit cost and markup. months = 1..24, default 4' })
  product(@Lang() locale: Locale, @Param('id') id: string, @Query() query: unknown) {
    return this.monitoring.adminProduct(id, parseInput(monthsQuerySchema, query).months, locale);
  }
}
