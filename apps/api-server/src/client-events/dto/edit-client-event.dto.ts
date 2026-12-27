import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsDateString,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export class SaveContentGroupDto {
  /** Every field of the group; one that is left out is emptied. */
  @IsObject()
  values: Record<string, unknown>;

  /** Used only while the invitation has no ceremony. */
  @IsOptional()
  @IsDateString()
  eventDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(191)
  locationDetails?: string;
}

export class ChangeSlugDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  slug: string;
}

export class ChangeTemplateDto {
  @ValidateIf((o: ChangeTemplateDto) => !o.templateId)
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  themeCode?: string;

  @ValidateIf((o: ChangeTemplateDto) => !o.themeCode)
  @IsUUID()
  templateId?: string;
}

export class OrderMediaDto {
  /** Every file of one place, in the order guests should see them. */
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(100)
  @IsUUID(undefined, { each: true })
  mediaIds: string[];
}
