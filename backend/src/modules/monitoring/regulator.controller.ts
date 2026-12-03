import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../../common/auth/auth.guard';
import { Roles, RolesGuard } from '../../common/auth/roles.guard';
import type { Locale } from '../../common/i18n';
import { Lang } from '../../common/request-context';
import { parseInput } from '../../common/zod';
import { ComparisonService } from '../comparison/comparison.service';
import { MonitoringService, alertQuerySchema, monthsQuerySchema } from './monitoring.service';

/**
 * The regulator's view: monopolists by name and their prices month by month, with the months that
 * stand out. Other sellers appear only as an unnamed market price. `months` = 1..24, default 4.
 */
@ApiTags('admin')
@ApiBearerAuth()
@Controller('admin/regulator')
@UseGuards(AuthGuard, RolesGuard)
@Roles('admin')
export class RegulatorController {
  constructor(
    private readonly monitoring: MonitoringService,
    /** Says which products the screens are restricted to (those the platform's sellers entered), if any. */
    private readonly comparisons: ComparisonService,
  ) {}

  @Get('summary')
  @ApiOperation({ summary: 'Counts for the months shown: monopolists, their products, alerts in total and by month' })
  async summary(@Query() query: unknown) {
    return this.monitoring.summary(parseInput(monthsQuerySchema, query).months, await this.comparisons.scope());
  }

  @Get('alerts')
  @ApiOperation({ summary: 'Months where a monopolist\'s price rose 15% or more, or stood over 5% above the official price. Filter: kind' })
  async alerts(@Lang() locale: Locale, @Query() query: unknown) {
    return this.monitoring.alerts(parseInput(alertQuerySchema, query), locale, await this.comparisons.scope());
  }

  @Get('monopolists')
  @ApiOperation({ summary: 'Monopolists with the number of their products and alerts; those with alerts first' })
  async monopolists(@Query() query: unknown) {
    return this.monitoring.monopolists(parseInput(monthsQuerySchema, query).months, await this.comparisons.scope());
  }

  @Get('monopolists/:id')
  @ApiOperation({ summary: 'One monopolist: each product\'s price by month beside the official price and the market median' })
  monopolist(@Lang() locale: Locale, @Param('id') id: string, @Query() query: unknown) {
    return this.monitoring.monopolist(id, parseInput(monthsQuerySchema, query).months, locale);
  }

  @Get('products/:id')
  @ApiOperation({ summary: 'One product: every monopolist that sells it by month, the official price and the unnamed market band' })
  product(@Lang() locale: Locale, @Param('id') id: string, @Query() query: unknown) {
    return this.monitoring.regulatedProduct(id, parseInput(monthsQuerySchema, query).months, locale);
  }
}
