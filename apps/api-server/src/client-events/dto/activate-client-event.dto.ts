import { Type } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { SELECTABLE_PACKAGE_CODES } from 'pricing';
import { PublicDraftOrderOptionsDto } from '../../events/dto/create-public-draft.dto';

/** The price is never sent: the server works it out from this choice. */
export class ActivateClientEventDto {
  @IsString()
  @IsIn([...SELECTABLE_PACKAGE_CODES])
  packageCode: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => PublicDraftOrderOptionsDto)
  options?: PublicDraftOrderOptionsDto;

  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  clientWhatsapp: string;
}
