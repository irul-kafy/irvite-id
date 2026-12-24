import { IsInt, IsNotEmpty, IsString, MaxLength, Min } from 'class-validator';
import { CreateMediaDto } from './create-media.dto';

export class MediaUploadTicketDto extends CreateMediaDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  contentType: string;

  @IsInt()
  @Min(1)
  size: number;
}

export class RegisterMediaUploadDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(4096)
  ticket: string;
}
