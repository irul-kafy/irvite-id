import { IsBoolean } from 'class-validator';

export class SetFamilyScannerDto {
  @IsBoolean()
  enabled!: boolean;
}
