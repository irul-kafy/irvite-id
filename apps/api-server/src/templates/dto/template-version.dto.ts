import { Type } from 'class-transformer';
import {
  IsISO8601,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { TemplateConfigDto } from './template-config.dto';

export class CreateDraftVersionDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  changelog?: string;
}

export class SaveDraftVersionDto {
  @IsObject()
  @ValidateNested()
  @Type(() => TemplateConfigDto)
  config!: TemplateConfigDto;

  @IsISO8601()
  expectedUpdatedAt!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  changelog?: string;
}

export class PublishTemplateVersionDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  changelog?: string;
}

export class RollbackTemplateVersionDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  changelog?: string;
}
