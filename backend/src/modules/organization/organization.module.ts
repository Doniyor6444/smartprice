import { Global, Module } from '@nestjs/common';
import { MeController } from './me.controller';
import { OrganizationService } from './organization.service';
import { RegistryService } from './registry.service';

/** Legal entities and the registry that decides which of them may be monopolists. */
@Global()
@Module({
  controllers: [MeController],
  providers: [RegistryService, OrganizationService],
  exports: [RegistryService, OrganizationService],
})
export class OrganizationModule {}
