import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDefined,
  IsIn,
  IsInt,
  IsISO8601,
  IsObject,
  IsOptional,
  IsUUID,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { UploadTicketFileDto } from '../../templates/dto/upload-tickets.dto';
import { TemplateConfigDto } from '../../templates/dto/template-config.dto';
import {
  TEMPLATE_PACKAGE_LIMITS,
  type TemplateAssetSlot,
} from '../../templates/template-package';

/** The catalog thumbnail belongs to a template, never to an event. */
export type DesignAssetSlot = Exclude<TemplateAssetSlot, 'thumbnail'>;

export const DESIGN_ASSET_SLOTS: readonly DesignAssetSlot[] = [
  'background',
  'ornament',
  'image',
  'music',
  'video',
  'videoPoster',
];

const DRAFT_SOURCES = [
  'current',
  'origin',
  'version',
  'template',
  'blank',
] as const;

export class CreateDesignDraftDto {
  @IsIn(DRAFT_SOURCES)
  from!: (typeof DRAFT_SOURCES)[number];

  @ValidateIf((dto: CreateDesignDraftDto) => dto.from === 'version')
  @IsUUID()
  versionId?: string;

  @ValidateIf((dto: CreateDesignDraftDto) => dto.from === 'template')
  @IsUUID()
  templateId?: string;

  /** With 'blank': the empty design of the studio that asks. */
  @ValidateIf((dto: CreateDesignDraftDto) => dto.from === 'blank')
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => TemplateConfigDto)
  config?: TemplateConfigDto;

  /** Required when a draft exists: its content is replaced. */
  @IsOptional()
  @IsISO8601()
  expectedUpdatedAt?: string;

  /** With 'current': the live version the caller has open, so a newer one is not overwritten. */
  @IsOptional()
  @IsUUID()
  expectedPublishedId?: string;
}

export class DesignAssetRefDto {
  @IsIn(DESIGN_ASSET_SLOTS)
  slot!: string;

  @IsInt()
  @Min(0)
  @Max(23)
  order!: number;

  @IsUUID()
  assetId!: string;
}

export class SaveDesignDraftDto {
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => TemplateConfigDto)
  config!: TemplateConfigDto;

  @IsArray()
  @ArrayMaxSize(TEMPLATE_PACKAGE_LIMITS.files)
  @ValidateNested({ each: true })
  @Type(() => DesignAssetRefDto)
  assets!: DesignAssetRefDto[];

  @IsISO8601()
  expectedUpdatedAt!: string;
}

export class PublishDesignDto {
  @IsISO8601()
  expectedUpdatedAt!: string;
}

export class DesignUploadTicketsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(TEMPLATE_PACKAGE_LIMITS.files)
  @ValidateNested({ each: true })
  @Type(() => UploadTicketFileDto)
  files!: UploadTicketFileDto[];
}
