import { Module } from '@nestjs/common';
import { MonitoringController } from './monitoring.controller';
import { MonitoringService } from './monitoring.service';
import { RegulatorController } from './regulator.controller';

/** Market monitoring: monthly prices for sellers (/monitoring) and for the regulator (/admin/regulator). */
@Module({
  controllers: [MonitoringController, RegulatorController],
  providers: [MonitoringService],
  exports: [MonitoringService],
})
export class MonitoringModule {}
