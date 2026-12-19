import {
  IsOptional,
  IsInt,
  Min,
  Max,
  IsString,
  MinLength,
  IsBoolean,
  IsDateString,
  IsIn,
  Matches,
} from 'class-validator';
import { Type } from 'class-transformer';
import { LangQueryDto } from './lang-query.dto';
import { ToBoolean } from './to-boolean';

export class QueryDto extends LangQueryDto {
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
  limit?: number = 10;

  @IsOptional()
  @IsString()
  @MinLength(3)
  search?: string;

  @IsOptional()
  @IsInt()
  category_id?: number;

  @IsOptional()
  @IsInt()
  sub_category_id?: number;

  @IsOptional()
  @IsString()
  category_alias?: string;

  @IsOptional()
  @IsString()
  sub_category_alias?: string;

  @IsOptional()
  @IsInt()
  section_id?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  place_id?: number;

  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  is_active?: boolean;

  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  is_featured?: boolean;

  @IsOptional()
  @IsDateString()
  start_date?: string;

  @IsOptional()
  @IsDateString()
  end_date?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  event_category_id?: number;

  @IsOptional()
  @IsInt()
  emotion_id?: number;

  @IsOptional()
  @IsInt()
  city_id?: number;

  /** Comma-separated emotion ids; rows having any of them are returned. */
  @IsOptional()
  @Matches(/^\d{1,9}(,\d{1,9})*$/)
  emotion_ids?: string;

  /** Events only: `upcoming` (includes ongoing) or `past`. */
  @IsOptional()
  @IsIn(['upcoming', 'past'])
  period?: 'upcoming' | 'past';

  // Used inside ORDER BY, so only known columns are allowed.
  @IsOptional()
  @IsIn(['id', 'start_date', 'end_date', 'price', 'createdAt'])
  sort_field?: string;

  @IsOptional()
  @IsIn(['ASC', 'DESC', 'asc', 'desc'])
  sort_order?: string;
}
