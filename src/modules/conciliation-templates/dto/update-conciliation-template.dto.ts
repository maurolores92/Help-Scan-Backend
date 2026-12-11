import { PartialType } from '@nestjs/mapped-types';
import { CreateConciliationTemplateDto } from './create-conciliation-template.dto';

export class UpdateConciliationTemplateDto extends PartialType(
  CreateConciliationTemplateDto,
) {}
