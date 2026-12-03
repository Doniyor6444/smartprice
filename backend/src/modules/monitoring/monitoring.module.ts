import { Module } from '@nestjs/common';
import { MonitoringController } from './monitoring.controller';
import { MonitoringService } from './monitoring.service';

/**
 * Market monitoring: monthly prices for sellers (/monitoring). The regulator's controller (/admin/regulator)
 * is registered in the app module: it also asks the comparison service which products to show.
 */
@Module({
  controllers: [MonitoringController],
  providers: [MonitoringService],
  exports: [MonitoringService],
})
export class MonitoringModule {}
