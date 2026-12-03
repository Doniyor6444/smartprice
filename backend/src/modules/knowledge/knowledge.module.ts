import { Global, Module } from '@nestjs/common';
import { CostTemplateService } from './cost-template.service';
import { KnowledgeService } from './knowledge.service';
import { QuestionGenerator } from './question-generator';
import { QuestionService } from './question.service';

@Global()
@Module({ providers: [KnowledgeService, CostTemplateService, QuestionService, QuestionGenerator], exports: [KnowledgeService, CostTemplateService, QuestionService, QuestionGenerator] })
export class KnowledgeModule {}
