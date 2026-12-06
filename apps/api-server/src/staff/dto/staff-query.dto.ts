import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class StaffQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsIn(['all', 'active', 'inactive'])
  status?: 'all' | 'active' | 'inactive' = 'all';

  @IsOptional()
  @IsIn(['ALL', 'ADMIN', 'STAFF', 'TEMPLATE_EDITOR'])
  role?: 'ALL' | 'ADMIN' | 'STAFF' | 'TEMPLATE_EDITOR' = 'ALL';
}
