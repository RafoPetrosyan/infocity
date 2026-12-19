import { IsIn, IsOptional } from 'class-validator';
import { LanguageEnumArray } from './index';

/**
 * The language can be passed in the query string (see the I18nModule
 * resolvers). Query DTOs extend this class, otherwise the global ValidationPipe
 * rejects `?lang=hy` as an unknown property.
 */
export class LangQueryDto {
  @IsOptional()
  @IsIn(LanguageEnumArray)
  lang?: string;

  @IsOptional()
  @IsIn(LanguageEnumArray)
  locale?: string;

  @IsOptional()
  @IsIn(LanguageEnumArray)
  'x-language-code'?: string;
}
