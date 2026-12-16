import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  TEMPLATE_PACKAGE_LIMITS,
  type TemplateAssetSlot,
} from '../template-package';

const TEMPLATE_ASSET_SLOTS: readonly TemplateAssetSlot[] = [
  'thumbnail',
  'background',
  'ornament',
  'image',
  'music',
  'video',
  'videoPoster',
];

export class UploadTicketFileDto {
  @IsIn(TEMPLATE_ASSET_SLOTS)
  slot!: TemplateAssetSlot;

  @IsInt()
  @Min(0)
  @Max(23)
  order!: number;

  @IsString()
  @IsNotEmpty()
  contentType!: string;

  @IsInt()
  @Min(1)
  size!: number;
}

export class UploadTicketsDto {
  @IsOptional()
  @IsUUID()
  templateId?: string;

  @IsArray()
  @ArrayMinSize(0)
  @ArrayMaxSize(TEMPLATE_PACKAGE_LIMITS.files)
  @ValidateNested({ each: true })
  @Type(() => UploadTicketFileDto)
  files!: UploadTicketFileDto[];
}
