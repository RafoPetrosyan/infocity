import { LangQueryDto } from '../../../types/lang-query.dto';
import { IsInt, IsOptional, IsString } from 'class-validator';
import { Transform } from 'class-transformer';

export class QueryContactsDto extends LangQueryDto {
  @IsOptional()
  @IsInt()
  @Transform(({ value }) => (value ? parseInt(value) : 1))
  page?: number = 1;

  @IsOptional()
  @IsInt()
  @Transform(({ value }) => (value ? parseInt(value) : 10))
  limit?: number = 10;

  @IsOptional()
  @IsString()
  search?: string;
}

