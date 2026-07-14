import { isMongoDuplicateKeyError } from './mongo-error.util';

describe('isMongoDuplicateKeyError', () => {
  it('recognizes only Mongo duplicate-key errors', () => {
    expect(isMongoDuplicateKeyError({ code: 11000 })).toBe(true);
    expect(isMongoDuplicateKeyError({ code: 13 })).toBe(false);
    expect(isMongoDuplicateKeyError(null)).toBe(false);
  });
});
