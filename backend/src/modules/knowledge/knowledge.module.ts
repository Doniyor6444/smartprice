import { Global, Module } from '@nestjs/common';
import { CostTemplateService } from './cost-template.service';
import { KnowledgeService } from './knowledge.service';
import { QuestionService } from './question.service';

@Global()
@Module({ providers: [KnowledgeService, CostTemplateService, QuestionService], exports: [KnowledgeService, CostTemplateService, QuestionService] })
export class KnowledgeModule {}
