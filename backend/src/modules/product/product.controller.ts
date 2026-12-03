import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBody, ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Locale } from '../../common/i18n';
import { AuthGuard } from '../../common/auth/auth.guard';
import { UserId } from '../../common/auth/current-user';
import { OnboardedGuard } from '../../common/auth/onboarded.guard';
import { Roles, RolesGuard } from '../../common/auth/roles.guard';
import { Lang } from '../../common/request-context';
import { jsonSchemaOf, parseInput } from '../../common/zod';
import { CostTemplateService } from '../knowledge/cost-template.service';
import { QuestionService } from '../knowledge/question.service';
import { MarketService } from '../market/market.service';
import { createProductSchema, ProductService, toProductDto, updateProductSchema } from './product.service';

@ApiTags('product')
@ApiBearerAuth()
@UseGuards(AuthGuard, RolesGuard, OnboardedGuard)
@Roles('user')
@Controller('products')
export class ProductController {
  constructor(
    private readonly products: ProductService,
    private readonly market: MarketService,
    private readonly questions: QuestionService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Create a product; only `name` is required' })
  @ApiBody({ schema: jsonSchemaOf(createProductSchema) })
  async create(@UserId() userId: string, @Lang() locale: Locale, @Body() body: unknown) {
    const product = await this.products.create(userId, parseInput(createProductSchema, body), locale);
    // Not awaited: the product is looked up on the web while the user is still typing a first message.
    void this.market.prefetch(product.id);
    return product;
  }

  @Get()
  @ApiOperation({ summary: 'My products, newest first' })
  async list(@UserId() userId: string) {
    return { products: (await this.products.listOwned(userId)).map(toProductDto) };
  }

  @Get(':id')
  async get(@UserId() userId: string, @Param('id') id: string) {
    return toProductDto(await this.products.getOwned(userId, id));
  }

  @Patch(':id')
  @ApiBody({ schema: jsonSchemaOf(updateProductSchema) })
  async update(@UserId() userId: string, @Param('id') id: string, @Body() body: unknown) {
    const product = await this.products.getOwned(userId, id);
    return toProductDto(await this.products.update(product, parseInput(updateProductSchema, body)));
  }

  @Get(':id/questions')
  @ApiOperation({ summary: 'Progress through the cost questions: the template in use, how many required questions are settled, and the current one' })
  async progress(@UserId() userId: string, @Lang() locale: Locale, @Param('id') id: string) {
    return this.questions.progress(await this.products.getOwned(userId, id), locale);
  }
}

@ApiTags('product')
@ApiBearerAuth()
@UseGuards(AuthGuard, RolesGuard, OnboardedGuard)
@Roles('user')
@Controller('cost-templates')
export class CostTemplateController {
  constructor(private readonly templates: CostTemplateService) {}

  @Get()
  @ApiOperation({ summary: 'Kinds of business the cost questions are tailored to; use an id as `costTemplate` on a product' })
  list(@Lang() locale: Locale) {
    return { templates: this.templates.list(locale) };
  }
}
