import { Type } from 'class-transformer';
import {
  IsBoolean,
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

  /** Sent by the studio's autosave: the activity-log row is coalesced (one per draft per user per 10 min). */
  @IsOptional()
  @IsBoolean()
  autosave?: boolean;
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
