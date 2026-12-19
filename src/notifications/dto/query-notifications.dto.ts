import { LangQueryDto } from '../../../types/lang-query.dto';
import { ToBoolean } from '../../../types/to-boolean';
import { IsBoolean, IsInt, IsOptional } from 'class-validator';
import { Type } from 'class-transformer';

export class QueryNotificationsDto extends LangQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  limit?: number = 10;

  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  read?: boolean;
}
