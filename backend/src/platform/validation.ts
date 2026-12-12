import { type ValidationError, ValidationPipe } from '@nestjs/common';
import { problems, type ProblemDetail } from './problem';

const CONSTRAINT_TO_CODE: Record<string, string> = {
  minLength: 'TOO_SHORT',
  maxLength: 'TOO_LONG',
  arrayMaxSize: 'TOO_MANY',
  min: 'OUT_OF_RANGE',
  max: 'OUT_OF_RANGE',
  isInt: 'INVALID_VALUE',
  isEmail: 'INVALID_FORMAT',
  matches: 'INVALID_FORMAT',
  isUuid: 'INVALID_FORMAT',
  isIn: 'INVALID_VALUE',
  isEnum: 'INVALID_VALUE',
};

function flatten(errors: ValidationError[], prefix = ''): ProblemDetail[] {
  return errors.flatMap((e) => {
    const field = prefix ? `${prefix}.${e.property}` : e.property;
    if (e.children && e.children.length > 0 && !e.constraints) return flatten(e.children, field);
    const empty = e.value === undefined || e.value === null || e.value === '';
    const keys = Object.keys(e.constraints ?? {});
    const code = empty ? 'REQUIRED' : (keys.map((k) => CONSTRAINT_TO_CODE[k]).find(Boolean) ?? 'INVALID_VALUE');
    return [{ field, code }];
  });
}

export const validationPipe = () =>
  new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: (errors) => problems.validation(flatten(errors)),
  });
