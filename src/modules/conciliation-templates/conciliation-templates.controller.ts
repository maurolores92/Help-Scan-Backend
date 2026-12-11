import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Auth } from '../auth/decorators/auth.decorator';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { ConciliationTemplatesService } from './conciliation-templates.service';
import { CreateConciliationTemplateDto } from './dto/create-conciliation-template.dto';
import { UpdateConciliationTemplateDto } from './dto/update-conciliation-template.dto';

/** Configuración de los tipos de "Conciliación Completa" de cada compañía. */
@Auth()
@Controller('conciliation-templates')
export class ConciliationTemplatesController {
  constructor(
    private readonly templatesService: ConciliationTemplatesService,
  ) {}

  /** Lo consultan también los operadores de documentos para elegir qué conciliación ver. */
  @Get()
  @RequirePermission(
    'VIEW_DOCUMENTS',
    'VIEW_CONCILIATION_TEMPLATES',
    'MANAGE_CONCILIATION_TEMPLATES',
  )
  findAll(@GetUser() user: any, @Query('active') active?: string) {
    return this.templatesService.findAll(user, active === 'true');
  }

  @Post()
  @RequirePermission('MANAGE_CONCILIATION_TEMPLATES')
  create(@GetUser() user: any, @Body() dto: CreateConciliationTemplateDto) {
    return this.templatesService.create(dto, user);
  }

  @Patch(':id')
  @RequirePermission('MANAGE_CONCILIATION_TEMPLATES')
  update(
    @GetUser() user: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateConciliationTemplateDto,
  ) {
    return this.templatesService.update(id, dto, user);
  }

  @Delete(':id')
  @RequirePermission('MANAGE_CONCILIATION_TEMPLATES')
  remove(@GetUser() user: any, @Param('id', ParseIntPipe) id: number) {
    return this.templatesService.remove(id, user);
  }
}
