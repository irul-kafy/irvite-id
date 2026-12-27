import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import {
  PUBLIC_DRAFT_MAX_SUBMITTED_PHOTOS,
  type PublicDraftPhotoInput,
} from '../../events/dto/create-public-draft.dto';

/** Names come from the form, or from the content filled in on a demo page. */
export class CreateClientEventDto {
  @IsOptional()
  @IsIn(['catalog', 'blank'])
  startMode?: 'catalog' | 'blank';

  @IsOptional()
  @IsUUID()
  templateId?: string;

  @ValidateIf(
    (o: CreateClientEventDto) => o.startMode !== 'blank' && !o.templateId,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  themeCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  partnerOneName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  partnerTwoName?: string;

  @IsOptional()
  @IsDateString()
  eventDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  locationDetails?: string;

  @IsOptional()
  @IsObject()
  content?: Record<string, unknown>;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(PUBLIC_DRAFT_MAX_SUBMITTED_PHOTOS)
  photos?: PublicDraftPhotoInput[];
}
