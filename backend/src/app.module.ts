import { Module } from '@nestjs/common';
import { CommonModule } from './common/common.module';
import { HealthController } from './health.controller';
import { AdminModule } from './modules/admin/admin.module';
import { MonitoringModule } from './modules/monitoring/monitoring.module';
import { RegulatorController } from './modules/monitoring/regulator.controller';
import { AdminMarketController } from './modules/comparison/admin-market.controller';
import { ComparisonController } from './modules/comparison/comparison.controller';
import { ComparisonService } from './modules/comparison/comparison.service';
import { AiModule } from './modules/ai/ai.module';
import { AuthModule } from './modules/auth/auth.module';
import { CatalogService } from './modules/catalog/catalog.service';
import { CalculationService } from './modules/calculation/calculation.service';
import { ChatController } from './modules/chat/chat.controller';
import { ChatService } from './modules/chat/chat.service';
import { IntroController } from './modules/intro/intro.controller';
import { IntroService } from './modules/intro/intro.service';
import { CollectorService } from './modules/collector/collector.service';
import { ListingJudge } from './modules/collector/listing-judge';
import { WebPriceSearch } from './modules/collector/web-search';
import { CostController } from './modules/cost/cost.controller';
import { CostService } from './modules/cost/cost.service';
import { JobModule } from './modules/job/job.module';
import { KnowledgeModule } from './modules/knowledge/knowledge.module';
import { OrganizationModule } from './modules/organization/organization.module';
import { MarketService } from './modules/market/market.service';
import { ProductNormalizer } from './modules/product/product-normalizer';
import { CostTemplateController, ProductController } from './modules/product/product.controller';
import { ProductService } from './modules/product/product.service';
import { ReferenceService } from './modules/reference/reference.service';
import { Advisor } from './modules/report/advisor';
import { ReportController } from './modules/report/report.controller';
import { ReportService } from './modules/report/report.service';
import { SchedulerService } from './modules/scheduler/scheduler.service';
import { UploadController } from './modules/upload/upload.controller';
import { UploadService } from './modules/upload/upload.service';
import { UserModule } from './modules/user/user.module';

/**
 * A modular monolith: infrastructure (config, database, cache, AI, knowledge, jobs) is provided by
 * global modules; the feature services below depend on each other directly and share one container.
 */
@Module({
  imports: [CommonModule, AiModule, KnowledgeModule, JobModule, UserModule, AuthModule, OrganizationModule, AdminModule, MonitoringModule],
  controllers: [HealthController, ProductController, CostTemplateController, CostController, ChatController, IntroController, ReportController, ComparisonController, RegulatorController, AdminMarketController, UploadController],
  providers: [
    ProductNormalizer,
    ProductService,
    CostService,
    CalculationService,
    ReferenceService,
    ListingJudge,
    WebPriceSearch,
    CollectorService,
    MarketService,
    CatalogService,
    SchedulerService,
    Advisor,
    ReportService,
    ComparisonService,
    ChatService,
    IntroService,
    UploadService,
  ],
})
export class AppModule {}
